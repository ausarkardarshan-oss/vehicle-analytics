"""Phase 3 Entrypoint: Real-time CPU vehicle detection + SORT tracking with unique IDs."""

import argparse
import logging
from pathlib import Path
import time
from typing import List, Tuple

import cv2
import numpy as np

from config import PROJECT_ROOT, load_config
from detector import VehicleDetector
from stream_reader import StreamReader
from tracker import SortTracker, TrackedVehicle

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("phase3-track")


def _color_for_id(track_id: int) -> Tuple[int, int, int]:
    """Deterministic distinct BGR color per tracking ID."""
    palette = [
        (46, 204, 113),
        (52, 152, 219),
        (241, 196, 15),
        (230, 126, 34),
        (155, 89, 182),
        (26, 188, 156),
        (231, 76, 60),
        (236, 240, 241),
    ]
    return palette[(track_id - 1) % len(palette)]


def draw_tracks(
    frame: np.ndarray,
    tracks: List[TrackedVehicle],
    total_unique_ids: int,
    fps: float,
) -> np.ndarray:
    """Draw tracked bounding boxes, IDs, motion trails, and HUD."""
    annotated = frame.copy()
    for trk in tracks:
        x1, y1, x2, y2 = trk.bbox
        color = _color_for_id(trk.track_id)
        thickness = 2 if trk.time_since_update == 0 else 1
        cv2.rectangle(annotated, (x1, y1), (x2, y2), color, thickness)

        # Motion trajectory trail
        if len(trk.history) >= 2:
            pts = np.array(trk.history, dtype=np.int32).reshape((-1, 1, 2))
            cv2.polylines(annotated, [pts], isClosed=False, color=color, thickness=2)
        cv2.circle(annotated, trk.centroid, 4, color, -1)

        status = "" if trk.time_since_update == 0 else " [pred]"
        label = f"ID #{trk.track_id} {trk.vehicle_type} {trk.confidence:.2f}{status}"
        (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.48, 1)
        if y1 >= th + 8:
            box_top, box_bottom, text_y = y1 - th - 6, y1, y1 - 4
        else:
            box_top, box_bottom, text_y = y1, y1 + th + 6, y1 + th + 2

        cv2.rectangle(annotated, (x1, box_top), (x1 + tw + 6, box_bottom), color, -1)
        cv2.putText(
            annotated,
            label,
            (x1 + 3, text_y),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.48,
            (15, 15, 15),
            1,
            cv2.LINE_AA,
        )

    h, _ = annotated.shape[:2]
    hud = f"SORT Tracker | Active: {len(tracks)} | Unique IDs: {total_unique_ids} | FPS: {fps:.1f}"
    cv2.rectangle(annotated, (8, h - 34), (470, h - 8), (20, 20, 20), -1)
    cv2.putText(
        annotated,
        hud,
        (14, h - 15),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.52,
        (240, 240, 240),
        1,
        cv2.LINE_AA,
    )
    return annotated


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Phase 3: CPU Vehicle Tracking (YOLOv8 + SORT)")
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
        logger.info("Saving annotated tracking video to: %s", out_path)

    snapshot_saved = False
    frame_idx = 0
    inferred_count = 0
    tracks: List[TrackedVehicle] = []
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
                inferred_count += 1

            elapsed = max(time.perf_counter() - t_start, 1e-6)
            fps = frame_idx / elapsed
            annotated = draw_tracks(resized, tracks, tracker.total_unique_ids, fps)

            if writer is not None:
                writer.write(annotated)

            if args.save_snapshot and not snapshot_saved and len(tracks) > 0 and inferred_count >= 5:
                snap_path = Path(args.save_snapshot)
                if not snap_path.is_absolute():
                    snap_path = PROJECT_ROOT / snap_path
                snap_path.parent.mkdir(parents=True, exist_ok=True)
                cv2.imwrite(str(snap_path), annotated)
                snapshot_saved = True
                logger.info("Saved sample tracking snapshot to: %s", snap_path)

            if frame_idx % 25 == 0:
                active_ids = [f"#{t.track_id}({t.vehicle_type})" for t in tracks]
                logger.info(
                    "Frames=%d | Inferred=%d | Active=%s | Total unique IDs=%d | Avg FPS=%.1f",
                    frame_idx,
                    inferred_count,
                    active_ids or "none",
                    tracker.total_unique_ids,
                    fps,
                )

            if args.show:
                cv2.imshow("Vehicle Analytics - Phase 3 Tracking", annotated)
                if cv2.waitKey(1) & 0xFF == ord("q"):
                    break

            if args.max_frames > 0 and frame_idx >= args.max_frames:
                logger.info("Reached max_frames=%d. Stopping.", args.max_frames)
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
        "Completed: read=%d frames, inferred=%d frames, total unique vehicle IDs assigned=%d",
        frame_idx,
        inferred_count,
        tracker.total_unique_ids,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
