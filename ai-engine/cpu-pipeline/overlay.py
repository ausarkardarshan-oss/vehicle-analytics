"""Shared OpenCV annotation renderer with category styling and non-overlapping labels."""

from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np

from line_counter import VirtualLineCounter
from tracker import TrackedVehicle

CATEGORY_STYLES: Dict[str, dict] = {
    "Car": {"color": (246, 130, 59), "thickness": 2},
    "Motorcycle": {"color": (11, 158, 245), "thickness": 2},
    "Bicycle": {"color": (8, 179, 234), "thickness": 2},
    "Bus": {"color": (129, 185, 16), "thickness": 3},
    "Truck": {"color": (241, 102, 99), "thickness": 3},
    "Other": {"color": (184, 163, 148), "thickness": 2},
}


def format_vehicle_label(
    vehicle_type: str,
    track_id: int,
    vehicle_color: str,
    confidence: float,
    predicted: bool = False,
) -> str:
    """Format bounding-box label: e.g. 'Car | ID: 12 | White | 92%'."""
    conf_pct = int(round(confidence * 100))
    base = f"{vehicle_type} | ID: {track_id} | {vehicle_color} | {conf_pct}%"
    return f"{base} [pred]" if predicted else base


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
    """Find a non-overlapping rectangle for a vehicle label."""
    x1, y1, x2, y2 = bbox
    box_w = text_w + 8
    box_h = text_h + 8
    lx1 = max(2, min(x1, frame_w - box_w - 2))

    candidates = [
        (lx1, y1 - box_h, lx1 + box_w, y1),
        (lx1, y1 + 2, lx1 + box_w, y1 + 2 + box_h),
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

    # Fallback: clamp first candidate inside frame
    cy1 = max(2, min(y1 - box_h if y1 >= box_h + 2 else y1 + 2, frame_h - box_h - 2))
    return (lx1, cy1, lx1 + box_w, cy1 + box_h)


def _draw_corner_accents(
    frame: np.ndarray,
    bbox: Tuple[int, int, int, int],
    color: Tuple[int, int, int],
    length: int = 10,
) -> None:
    x1, y1, x2, y2 = bbox
    clen = min(length, max(4, (x2 - x1) // 4), max(4, (y2 - y1) // 4))
    cv2.line(frame, (x1, y1), (x1 + clen, y1), color, 3)
    cv2.line(frame, (x1, y1), (x1, y1 + clen), color, 3)
    cv2.line(frame, (x2, y1), (x2 - clen, y1), color, 3)
    cv2.line(frame, (x2, y1), (x2, y1 + clen), color, 3)
    cv2.line(frame, (x1, y2), (x1 + clen, y2), color, 3)
    cv2.line(frame, (x1, y2), (x1, y2 - clen), color, 3)
    cv2.line(frame, (x2, y2), (x2 - clen, y2), color, 3)
    cv2.line(frame, (x2, y2), (x2, y2 - clen), color, 3)


def draw_analytics_frame(
    frame: np.ndarray,
    tracks: List[TrackedVehicle],
    track_colors: Dict[int, str],
    counter: Optional[VirtualLineCounter],
    fps: float,
    flash_frames: int = 0,
) -> np.ndarray:
    """Draw counting line, category-styled boxes, non-overlapping labels, and HUD."""
    annotated = frame.copy()
    frame_h, frame_w = annotated.shape[:2]

    if counter is not None:
        line_color = (0, 255, 255) if flash_frames > 0 else (56, 189, 248)
        cv2.line(
            annotated,
            counter.line_p1,
            counter.line_p2,
            line_color,
            3 if flash_frames > 0 else 2,
        )

    occupied_labels: List[Tuple[int, int, int, int]] = [
        (8, frame_h - 34, 470, frame_h - 6)
    ]

    for trk in tracks:
        x1, y1, x2, y2 = trk.bbox
        style = CATEGORY_STYLES.get(trk.vehicle_type, CATEGORY_STYLES["Other"])
        color = style["color"]
        is_pred = trk.time_since_update > 0
        thickness = 1 if is_pred else style["thickness"]

        cv2.rectangle(annotated, (x1, y1), (x2, y2), color, thickness)
        if not is_pred:
            _draw_corner_accents(annotated, trk.bbox, color)

        if len(trk.history) >= 2:
            pts = np.array(trk.history, dtype=np.int32).reshape((-1, 1, 2))
            cv2.polylines(annotated, [pts], isClosed=False, color=color, thickness=2)

        if trk.vehicle_type in ("Motorcycle", "Bicycle"):
            cv2.drawMarker(
                annotated, trk.centroid, color, markerType=cv2.MARKER_DIAMOND, markerSize=8, thickness=2
            )
        else:
            cv2.circle(annotated, trk.centroid, 4, color, -1)

        est_color = track_colors.get(trk.track_id, "Other")
        label = format_vehicle_label(
            trk.vehicle_type,
            trk.track_id,
            est_color,
            trk.confidence,
            predicted=is_pred,
        )
        (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.44, 1)
        rect = _choose_label_rect(trk.bbox, tw, th, frame_w, frame_h, occupied_labels)
        occupied_labels.append(rect)

        rx1, ry1, rx2, ry2 = rect
        cv2.rectangle(annotated, (rx1, ry1), (rx2, ry2), color, -1)
        cv2.putText(
            annotated,
            label,
            (rx1 + 4, ry2 - 5),
            cv2.FONT_HERSHEY_SIMPLEX,
            0.44,
            (15, 23, 42),
            1,
            cv2.LINE_AA,
        )

    if counter is not None:
        hud = (
            f"Tracked: {len(tracks)} | Crossed: {counter.total_count} "
            f"(In: {counter.incoming_count}, Out: {counter.outgoing_count}) | FPS: {fps:.1f}"
        )
    else:
        hud = f"Tracked: {len(tracks)} | FPS: {fps:.1f}"

    cv2.rectangle(annotated, (8, frame_h - 32), (465, frame_h - 6), (15, 23, 42), -1)
    cv2.putText(
        annotated,
        hud,
        (14, frame_h - 13),
        cv2.FONT_HERSHEY_SIMPLEX,
        0.48,
        (241, 245, 249),
        1,
        cv2.LINE_AA,
    )
    return annotated
