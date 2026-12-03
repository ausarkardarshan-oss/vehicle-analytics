"""Phase 6+ Unified CPU AI Engine: Stream -> YOLO -> SORT -> Color -> Line Counter -> PostgreSQL."""

import argparse
import logging
from pathlib import Path
import time
from typing import Dict, List
import uuid

import cv2

from color_classifier import VehicleColorClassifier
from config import PROJECT_ROOT, load_config
from db_writer import AsyncDatabaseWriter
from detector import VehicleDetector
from line_counter import VirtualLineCounter
from overlay import draw_analytics_frame, format_vehicle_label
from rtsp_publisher import RtspFramePublisher
from snapshot_manager import SnapshotManager
from stream_reader import StreamReader
from tracker import SortTracker, TrackedVehicle

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("vehicle-ai-engine")


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Real-Time Vehicle Analytics CPU Pipeline (Detection, Tracking, Color, Line Crossing, PostgreSQL)"
    )
    parser.add_argument("--source", type=str, default=None, help="Override RTSP URL or MP4 path")
    parser.add_argument("--max-frames", type=int, default=0, help="Stop after N read frames (0 = infinite)")
    parser.add_argument("--show", action="store_true", help="Display live OpenCV preview window")
    parser.add_argument("--no-db", action="store_true", help="Disable PostgreSQL persistence (dry-run)")
    parser.add_argument(
        "--publish-annotated",
        action="store_true",
        help="Publish annotated frames via FFmpeg to rtsp://localhost:8554/traffic_annotated",
    )
    parser.add_argument("--save-video", type=str, default="", help="Optional path to save annotated MP4")
    parser.add_argument("--save-snapshot", type=str, default="", help="Optional path to save snapshot JPEG")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    cfg = load_config()
    source = args.source or cfg.rtsp_url
    session_id = uuid.uuid4().hex[:16]

    detector = VehicleDetector(
        model_path=cfg.model_path,
        vehicle_classes=cfg.vehicle_classes,
        confidence_threshold=cfg.confidence_threshold,
        iou_threshold=cfg.iou_threshold,
        imgsz=cfg.imgsz,
        cpu_threads=cfg.cpu_threads,
        class_thresholds=cfg.class_thresholds,
    )
    tracker = SortTracker(
        max_age=cfg.track_max_age,
        min_hits=cfg.track_min_hits,
        iou_threshold=cfg.track_iou_threshold,
        max_history=cfg.track_max_history,
    )
    color_clf = VehicleColorClassifier()
    snapshot_mgr = SnapshotManager()
    counter = VirtualLineCounter(
        line_p1_norm=cfg.line_p1,
        line_p2_norm=cfg.line_p2,
        frame_width=cfg.input_width,
        frame_height=cfg.input_height,
        incoming_side=cfg.incoming_side,
    )
    reader = StreamReader(
        source=source,
        rtsp_transport=cfg.rtsp_transport,
        reconnect_delay=cfg.reconnect_delay_sec,
        max_reconnect_delay=cfg.max_reconnect_delay_sec,
        failure_threshold=cfg.read_failure_threshold,
    )

    db_writer: AsyncDatabaseWriter | None = None
    if not args.no_db:
        dsn = AsyncDatabaseWriter.build_dsn(
            host=cfg.pg_host,
            port=cfg.pg_port,
            dbname=cfg.pg_db,
            user=cfg.pg_user,
            password=cfg.pg_password,
        )
        db_writer = AsyncDatabaseWriter(dsn=dsn, session_id=session_id, source_mode="cpu-yolo")
        db_writer.start()

    if not reader.open():
        logger.error("Could not connect to initial source: %s", source)
        if db_writer is not None:
            db_writer.close()
        return 1

    writer = None
    if args.save_video:
        out_path = Path(args.save_video)
        if not out_path.is_absolute():
            out_path = PROJECT_ROOT / out_path
        out_path.parent.mkdir(parents=True, exist_ok=True)
        fourcc = cv2.VideoWriter_fourcc(*"mp4v")
        writer = cv2.VideoWriter(str(out_path), fourcc, 10.0, (cfg.input_width, cfg.input_height))

    rtsp_pub: RtspFramePublisher | None = None
    if args.publish_annotated:
        annotated_url = cfg.rtsp_url.rsplit("/", 1)[0] + "/traffic_annotated"
        rtsp_pub = RtspFramePublisher(
            rtsp_url=annotated_url,
            width=cfg.input_width,
            height=cfg.input_height,
            fps=10,
        )
        rtsp_pub.start()

    snapshot_saved = False
    frame_idx = 0
    flash_frames = 0
    tracks: List[TrackedVehicle] = []
    track_colors: Dict[int, str] = {}
    t_start = time.perf_counter()

    try:
        while True:
            ok, frame = reader.read_frame()
            if not ok or frame is None:
                if not reader.is_rtsp:
                    break
                continue

            frame_idx += 1
            resized = cv2.resize(frame, (cfg.input_width, cfg.input_height))

            if (frame_idx - 1) % cfg.frame_skip == 0:
                detections = detector.detect(resized)
                tracks = tracker.update(detections)
                for trk in tracks:
                    if trk.time_since_update == 0:
                        track_colors[trk.track_id] = color_clf.classify_track(
                            resized, trk.track_id, trk.bbox
                        )
                new_events = counter.update(tracks, track_colors)
                if new_events:
                    flash_frames = 6
                    track_map = {t.track_id: t for t in tracks}
                    for ev in new_events:
                        trk = track_map.get(ev.tracking_id)
                        if trk is not None:
                            lbl = format_vehicle_label(
                                ev.vehicle_type, ev.tracking_id, ev.vehicle_color, ev.confidence
                            )
                            ev.snapshot_filename = snapshot_mgr.save_vehicle_snapshot(
                                resized, trk.bbox, session_id, ev.tracking_id, lbl
                            )
                        logger.info("EVENT [session=%s]: %s", session_id, ev.to_dict())
                        if db_writer is not None:
                            db_writer.enqueue(ev)

            if flash_frames > 0:
                flash_frames -= 1

            elapsed = max(time.perf_counter() - t_start, 1e-6)
            fps = frame_idx / elapsed
            annotated = draw_analytics_frame(
                resized, tracks, track_colors, counter, fps, flash_frames
            )

            if writer is not None:
                writer.write(annotated)
            if rtsp_pub is not None:
                rtsp_pub.write(annotated)

            if args.save_snapshot and not snapshot_saved and counter.total_count > 0:
                snap_path = Path(args.save_snapshot)
                if not snap_path.is_absolute():
                    snap_path = PROJECT_ROOT / snap_path
                snap_path.parent.mkdir(parents=True, exist_ok=True)
                cv2.imwrite(str(snap_path), annotated)
                snapshot_saved = True

            if args.show:
                cv2.imshow("Vehicle Analytics - CPU Pipeline", annotated)
                if cv2.waitKey(1) & 0xFF == ord("q"):
                    break

            if args.max_frames > 0 and frame_idx >= args.max_frames:
                break
    except KeyboardInterrupt:
        logger.info("Interrupted by user.")
    finally:
        reader.release()
        if writer is not None:
            writer.release()
        if rtsp_pub is not None:
            rtsp_pub.close()
        if args.show:
            cv2.destroyAllWindows()
        if db_writer is not None:
            db_writer.close(timeout=5.0)

    logger.info(
        "Completed session=%s | frames=%d | Total=%d (In=%d, Out=%d)",
        session_id,
        frame_idx,
        counter.total_count,
        counter.incoming_count,
        counter.outgoing_count,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
