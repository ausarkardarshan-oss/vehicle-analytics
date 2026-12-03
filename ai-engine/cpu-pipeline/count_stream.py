"""Phase 5 Entrypoint: Detection + Tracking + Color + Directional Line Counting."""

import argparse
import logging
from pathlib import Path
import time
from typing import Dict, List

import cv2
import numpy as np

from color_classifier import VehicleColorClassifier
from config import PROJECT_ROOT, load_config
from detector import VehicleDetector
from line_counter import VehicleCrossingEvent, VirtualLineCounter
from overlay import draw_analytics_frame
from stream_reader import StreamReader
from tracker import SortTracker, TrackedVehicle

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("phase5-count")

SWATCH_BGR: Dict[str, tuple] = {
    "White": (245, 245, 245),
    "Black": (45, 45, 45),
    "Silver": (200, 200, 205),
    "Gray": (130, 130, 130),
    "Red": (50, 50, 230),
    "Blue": (225, 110, 40),
    "Green": (60, 185, 75),
    "Yellow": (40, 215, 240),
    "Other": (180, 130, 200),
}


def draw_counting_overlay(
    frame: np.ndarray,
    tracks: List[TrackedVehicle],
    track_colors: Dict[int, str],
    counter: VirtualLineCounter,
    fps: float,
    flash_frames: int,
) -> np.ndarray:
    """Draw virtual counting line, tracked vehicles, and directional counters."""
    annotated = frame.copy()

    line_color = (0, 255, 255) if flash_frames > 0 else (0, 200, 255)
    cv2.line(annotated, counter.line_p1, counter.line_p2, line_color, 3 if flash_frames > 0 else 2)

    for trk in tracks:
        x1, y1, x2, y2 = trk.bbox
        est_color = track_colors.get(trk.track_id, "Other")
        box_bgr = SWATCH_BGR.get(est_color, (200, 200, 200))
        crossed_mark = " [COUNTED]" if counter.has_crossed(trk.track_id) else ""
        cv2.rectangle(annotated, (x1, y1), (x2, y2), box_bgr, 2)

        if len(trk.history) >= 2:
            pts = np.array(trk.history, dtype=np.int32).reshape((-1, 1, 2))
            cv2.polylines(annotated, [pts], isClosed=False, color=box_bgr, thickness=2)
        cv2.circle(annotated, trk.centroid, 4, box_bgr, -1)

        label = f"#{trk.track_id} {est_color} {trk.vehicle_type}{crossed_mark}"
        (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.45, 1)
        if y1 >= th + 8:
            box_top, box_bottom, text_y = y1 - th - 6, y1, y1 - 4
        else:
            box_top, box_bottom, text_y = y1, y1 + th + 6, y1 + th + 2

        text_color = (240, 240, 240) if est_color in ("Black", "Blue", "Red") else (15, 15, 15)
        cv2.rectangle(annotated, (x1, box_top), (x1 + tw + 6, box_bottom), box_bgr, -1)
        cv2.putText(
            annotated,
            label,
            (x1 + 3, text_y),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.45,
            text_color,
            1,
            cv2.LINE_AA,
        )

    h, _ = annotated.shape[:2]
    hud = (
        f"Total: {counter.total_count} | In: {counter.incoming_count} "
        f"| Out: {counter.outgoing_count} | FPS: {fps:.1f}"
    )
    cv2.rectangle(annotated, (8, h - 32), (430, h - 6), (20, 20, 20), -1)
    cv2.putText(
        annotated,
        hud,
        (14, h - 13),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.50,
        (240, 240, 240),
        1,
        cv2.LINE_AA,
    )
    return annotated


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Phase 5: Virtual Line Crossing & Counting")
    parser.add_argument("--source", type=str, default=None, help="Override RTSP URL or MP4 path")
    parser.add_argument("--max-frames", type=int, default=0, help="Stop after N read frames (0 = infinite)")
    parser.add_argument("--show", action="store_true", help="Display live OpenCV preview window")
    parser.add_argument("--save-video", type=str, default="", help="Optional path to save annotated MP4")
    parser.add_argument("--save-snapshot", type=str, default="", help="Optional path to save snapshot JPEG")
    return parser.parse_args()


def main() -> int:
    args = parse_args()
    cfg = load_config()
    source = args.source or cfg.rtsp_url

    detector = VehicleDetector(
        model_path=cfg.model_path,
        vehicle_classes=cfg.vehicle_classes,
        confidence_threshold=cfg.confidence_threshold,
        iou_threshold=cfg.iou_threshold,
        imgsz=cfg.imgsz,
        cpu_threads=cfg.cpu_threads,
    )
    tracker = SortTracker(
        max_age=cfg.track_max_age,
        min_hits=cfg.track_min_hits,
        iou_threshold=cfg.track_iou_threshold,
        max_history=cfg.track_max_history,
    )
    color_clf = VehicleColorClassifier()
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

    if not reader.open():
        logger.error("Could not connect to initial source: %s", source)
        return 1

    writer = None
    if args.save_video:
        out_path = Path(args.save_video)
        if not out_path.is_absolute():
            out_path = PROJECT_ROOT / out_path
        out_path.parent.mkdir(parents=True, exist_ok=True)
        fourcc = cv2.VideoWriter_fourcc(*"mp4v")
        writer = cv2.VideoWriter(str(out_path), fourcc, 10.0, (cfg.input_width, cfg.input_height))

    snapshot_saved = False
    frame_idx = 0
    flash_frames = 0
    tracks: List[TrackedVehicle] = []
    track_colors: Dict[int, str] = {}
    all_events: List[VehicleCrossingEvent] = []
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
                    for ev in new_events:
                        all_events.append(ev)
                        logger.info("CROSSING EVENT: %s", ev.to_dict())

            if flash_frames > 0:
                flash_frames -= 1

            elapsed = max(time.perf_counter() - t_start, 1e-6)
            fps = frame_idx / elapsed
            annotated = draw_analytics_frame(
                resized, tracks, track_colors, counter, fps, flash_frames
            )

            if writer is not None:
                writer.write(annotated)

            if args.save_snapshot and not snapshot_saved and counter.total_count > 0:
                snap_path = Path(args.save_snapshot)
                if not snap_path.is_absolute():
                    snap_path = PROJECT_ROOT / snap_path
                snap_path.parent.mkdir(parents=True, exist_ok=True)
                cv2.imwrite(str(snap_path), annotated)
                snapshot_saved = True
                logger.info("Saved sample crossing snapshot to: %s", snap_path)

            if args.show:
                cv2.imshow("Vehicle Analytics - Phase 5 Counting", annotated)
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
        if args.show:
            cv2.destroyAllWindows()

    logger.info(
        "Completed: read=%d frames | Total=%d (Incoming=%d, Outgoing=%d)",
        frame_idx,
        counter.total_count,
        counter.incoming_count,
        counter.outgoing_count,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
