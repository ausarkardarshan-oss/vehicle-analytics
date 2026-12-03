"""Shared OpenCV annotation renderer with clean compact labels and counting-line HUD."""

from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np

from line_counter import VirtualLineCounter
from tracker import TrackedVehicle

CATEGORY_STYLES: Dict[str, dict] = {
    "Car": {"color": (70, 210, 80), "thickness": 2},
    "Motorcycle": {"color": (245, 200, 40), "thickness": 2},
    "Bicycle": {"color": (245, 200, 40), "thickness": 2},
    "Bus": {"color": (30, 165, 255), "thickness": 2},
    "Truck": {"color": (30, 165, 255), "thickness": 2},
    "Other": {"color": (190, 180, 160), "thickness": 2},
}


def format_vehicle_label(
    vehicle_type: str,
    track_id: int,
    vehicle_color: str,
    confidence: float,
    predicted: bool = False,
) -> str:
    """Format compact label matching '#34 CAR white 92%'."""
    conf_pct = int(round(confidence * 100))
    base = f"#{track_id} {vehicle_type.upper()} {vehicle_color.lower()} {conf_pct}%"
    return f"{base}*" if predicted else base


def _rects_overlap(a: Tuple[int, int, int, int], b: Tuple[int, int, int, int]) -> bool:
    return not (a[2] <= b[0] or a[0] >= b[2] or a[3] <= b[1] or a[1] >= b[3])


def _choose_label_rect(
    bbox: Tuple[int, int, int, int],
    text_w: int,
    text_h: int,
    frame_w: int,
    frame_h: int,
    occupied: List[Tuple[int, int, int, int]],
) -> Tuple[int, int, int, int]:
    """Find a compact non-overlapping rectangle for a vehicle label."""
    x1, y1, _x2, y2 = bbox
    box_w = text_w + 6
    box_h = text_h + 6
    lx1 = max(2, min(x1, frame_w - box_w - 2))

    candidates = [
        (lx1, y1 - box_h, lx1 + box_w, y1),
        (lx1, y1 + 1, lx1 + box_w, y1 + 1 + box_h),
        (lx1, y2, lx1 + box_w, y2 + box_h),
        (lx1, y1 - 2 * box_h - 2, lx1 + box_w, y1 - box_h - 2),
        (lx1, y2 + box_h + 2, lx1 + box_w, y2 + 2 * box_h + 2),
    ]

    for cand in candidates:
        cx1, cy1, cx2, cy2 = cand
        if cy1 < 2 or cy2 > frame_h - 2:
            continue
        if not any(_rects_overlap(cand, occ) for occ in occupied):
            return cand

    cy1 = max(2, min(y1 - box_h if y1 >= box_h + 2 else y1 + 2, frame_h - box_h - 2))
    return (lx1, cy1, lx1 + box_w, cy1 + box_h)


def draw_analytics_frame(
    frame: np.ndarray,
    tracks: List[TrackedVehicle],
    track_colors: Dict[int, str],
    counter: Optional[VirtualLineCounter],
    fps: float,
    flash_frames: int = 0,
) -> np.ndarray:
    """Draw yellow counting line, clean boxes with #ID TYPE color labels, and top-left HUD."""
    annotated = frame.copy()
    frame_h, frame_w = annotated.shape[:2]

    if counter is not None:
        line_color = (0, 255, 255)
        cv2.line(
            annotated,
            counter.line_p1,
            counter.line_p2,
            line_color,
            3 if flash_frames > 0 else 2,
        )

    # Reserve top-left HUD area so labels never overlap Count | FPS
    occupied_labels: List[Tuple[int, int, int, int]] = [(8, 8, 220, 34)]

    for trk in tracks:
        x1, y1, x2, y2 = trk.bbox
        style = CATEGORY_STYLES.get(trk.vehicle_type, CATEGORY_STYLES["Other"])
        color = style["color"]
        is_pred = trk.time_since_update > 0
        thickness = 1 if is_pred else style["thickness"]

        cv2.rectangle(annotated, (x1, y1), (x2, y2), color, thickness)

        est_color = track_colors.get(trk.track_id, "Other")
        label = format_vehicle_label(
            trk.vehicle_type,
            trk.track_id,
            est_color,
            trk.confidence,
            predicted=is_pred,
        )
        (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.40, 1)
        rect = _choose_label_rect(trk.bbox, tw, th, frame_w, frame_h, occupied_labels)
        occupied_labels.append(rect)

        rx1, ry1, rx2, ry2 = rect
        cv2.rectangle(annotated, (rx1, ry1), (rx2, ry2), color, -1)
        cv2.putText(
            annotated,
            label,
            (rx1 + 3, ry2 - 4),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.40,
            (15, 20, 25),
            1,
            cv2.LINE_AA,
        )

    if counter is not None:
        hud = f"Count: {counter.total_count} | FPS: {fps:.1f}"
    else:
        hud = f"Tracked: {len(tracks)} | FPS: {fps:.1f}"

    cv2.rectangle(annotated, (10, 10), (205, 34), (15, 18, 24), -1)
    cv2.putText(
        annotated,
        hud,
        (16, 26),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.48,
        (241, 245, 249),
        1,
        cv2.LINE_AA,
    )
    return annotated
