"""Phase 2 Entrypoint: Real-time CPU vehicle detection from RTSP or video file."""

import argparse
import logging
from pathlib import Path
import time
from typing import List

import cv2
import numpy as np

from config import PROJECT_ROOT, load_config
from detector import Detection, VehicleDetector
from stream_reader import StreamReader

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("phase2-detect")

CLASS_COLORS = {
    "Car": (0, 220, 120),
    "Motorcycle": (255, 180, 0),
    "Bus": (0, 140, 255),
    "Truck": (80, 80, 255),
    "Other": (200, 200, 200),
}


def draw_detections(frame: np.ndarray, detections: List[Detection], fps: float) -> np.ndarray:
    """Draw bounding boxes, vehicle labels, confidence scores, and FPS overlay."""
    annotated = frame.copy()
    for det in detections:
        x1, y1, x2, y2 = det.bbox
        color = CLASS_COLORS.get(det.vehicle_type, (200, 200, 200))
        cv2.rectangle(annotated, (x1, y1), (x2, y2), color, 2)

        label = f"{det.vehicle_type} {det.confidence:.2f}"
        (tw, th), baseline = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
        if y1 >= th + 8:
            box_top, box_bottom, text_y = y1 - th - 6, y1, y1 - 4
        else:
            box_top, box_bottom, text_y = y1, y1 + th + 6, y1 + th + 2
        cv2.rectangle(
            annotated,
            (x1, box_top),
            (x1 + tw + 6, box_bottom),
            color,
            -1,
        )
        cv2.putText(
            annotated,
            label,
            (x1 + 3, text_y),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.5,
            (15, 15, 15),
            1,
            cv2.LINE_AA,
        )

    h, w = annotated.shape[:2]
    hud = f"CPU YOLOv8 | Vehicles: {len(detections)} | FPS: {fps:.1f}"
    cv2.rectangle(annotated, (8, h - 34), (350, h - 8), (20, 20, 20), -1)
    cv2.putText(
        annotated,
        hud,
        (14, h - 15),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.55,
        (240, 240, 240),
        1,
        cv2.LINE_AA,
    )
    return annotated


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Phase 2: CPU Vehicle Detection via OpenCV + YOLO")
    parser.add_argument("--source", type=str, default=None, help="Override RTSP URL or MP4 path")
    parser.add_argument("--max-frames", type=int, default=0, help="Stop after N read frames (0 = infinite)")
    parser.add_argument("--show", action="store_true", help="Display live OpenCV preview window")
    parser.add_argument(
        "--save-video",
        type=str,
        default="",
        help="Optional path to save annotated MP4 (e.g. ai-engine/output/phase2_sample.mp4)",
    )
    parser.add_argument(
        "--save-snapshot",
        type=str,
        default="",
        help="Optional path to save a sample annotated frame JPEG",
    )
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
        logger.info("Saving annotated output video to: %s", out_path)

    snapshot_saved = False
    frame_idx = 0
    processed_count = 0
    total_detections = 0
    last_detections: List[Detection] = []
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
                last_detections = detector.detect(resized)
                processed_count += 1
                total_detections += len(last_detections)

            elapsed = max(time.perf_counter() - t_start, 1e-6)
            fps = frame_idx / elapsed
            annotated = draw_detections(resized, last_detections, fps)

            if writer is not None:
                writer.write(annotated)

            if args.save_snapshot and not snapshot_saved and len(last_detections) > 0:
                snap_path = Path(args.save_snapshot)
                if not snap_path.is_absolute():
                    snap_path = PROJECT_ROOT / snap_path
                snap_path.parent.mkdir(parents=True, exist_ok=True)
                cv2.imwrite(str(snap_path), annotated)
                snapshot_saved = True
                logger.info("Saved sample detection snapshot to: %s", snap_path)

            if processed_count > 0 and frame_idx % 25 == 0:
                summary = {}
                for d in last_detections:
                    summary[d.vehicle_type] = summary.get(d.vehicle_type, 0) + 1
                logger.info(
                    "Frames read=%d | Inferred=%d | Current detections=%s | Avg FPS=%.1f",
                    frame_idx,
                    processed_count,
                    summary or "none",
                    fps,
                )

            if args.show:
                cv2.imshow("Vehicle Analytics - Phase 2 Detection", annotated)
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
        "Completed: read=%d frames, inferred=%d frames, total vehicle detections=%d",
        frame_idx,
        processed_count,
        total_detections,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
