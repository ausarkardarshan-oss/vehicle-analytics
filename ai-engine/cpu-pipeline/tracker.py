"""Lightweight pure-NumPy SORT (Kalman Filter + Hungarian IoU) vehicle tracker."""

from collections import Counter, deque
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Deque, List, Optional, Tuple

import numpy as np

from detector import Detection


@dataclass
class TrackedVehicle:
    track_id: int
    bbox: Tuple[int, int, int, int]
    vehicle_type: str
    confidence: float
    centroid: Tuple[int, int]
    history: List[Tuple[int, int]]
    time_since_update: int
    first_seen_at: datetime
    last_seen_at: datetime


def _bbox_to_z(bbox: Tuple[int, int, int, int]) -> np.ndarray:
    """Convert [x1, y1, x2, y2] to [cx, cy, area, aspect_ratio]."""
    x1, y1, x2, y2 = bbox
    w = max(float(x2 - x1), 1.0)
    h = max(float(y2 - y1), 1.0)
    cx = x1 + w * 0.5
    cy = y1 + h * 0.5
    area = w * h
    ratio = w / h
    return np.array([[cx], [cy], [area], [ratio]], dtype=np.float64)


def _x_to_bbox(state: np.ndarray) -> Tuple[int, int, int, int]:
    """Convert Kalman state [cx, cy, area, ratio, ...] back to [x1, y1, x2, y2]."""
    cx = float(state[0, 0])
    cy = float(state[1, 0])
    area = max(float(state[2, 0]), 1.0)
    ratio = max(float(state[3, 0]), 0.1)
    w = np.sqrt(area * ratio)
    h = area / max(w, 1e-6)
    return (
        int(round(cx - w * 0.5)),
        int(round(cy - h * 0.5)),
        int(round(cx + w * 0.5)),
        int(round(cy + h * 0.5)),
    )


def _compute_iou_matrix(boxes_a: np.ndarray, boxes_b: np.ndarray) -> np.ndarray:
    """Compute pairwise IoU matrix between boxes_a (N,4) and boxes_b (M,4)."""
    if len(boxes_a) == 0 or len(boxes_b) == 0:
        return np.zeros((len(boxes_a), len(boxes_b)), dtype=np.float64)

    ax1, ay1, ax2, ay2 = boxes_a[:, 0:1], boxes_a[:, 1:2], boxes_a[:, 2:3], boxes_a[:, 3:4]
    bx1, by1, bx2, by2 = boxes_b[:, 0], boxes_b[:, 1], boxes_b[:, 2], boxes_b[:, 3]

    ix1 = np.maximum(ax1, bx1)
    iy1 = np.maximum(ay1, by1)
    ix2 = np.minimum(ax2, bx2)
    iy2 = np.minimum(ay2, by2)

    iw = np.maximum(0.0, ix2 - ix1)
    ih = np.maximum(0.0, iy2 - iy1)
    inter = iw * ih

    area_a = np.maximum(0.0, ax2 - ax1) * np.maximum(0.0, ay2 - ay1)
    area_b = np.maximum(0.0, bx2 - bx1) * np.maximum(0.0, by2 - by1)
    union = np.maximum(area_a + area_b - inter, 1e-6)
    return inter / union


def _linear_sum_assignment(cost_matrix: np.ndarray) -> Tuple[np.ndarray, np.ndarray]:
    """Exact Hungarian algorithm for rectangular cost matrices (minimization)."""
    n_rows, n_cols = cost_matrix.shape
    if n_rows == 0 or n_cols == 0:
        return np.empty(0, dtype=int), np.empty(0, dtype=int)

    transposed = False
    if n_rows > n_cols:
        cost = cost_matrix.T
        n_rows, n_cols = cost.shape
        transposed = True
    else:
        cost = cost_matrix

    # 1-indexed Jonker-Volgenant / Hungarian implementation (rows <= cols)
    u = np.zeros(n_rows + 1, dtype=np.float64)
    v = np.zeros(n_cols + 1, dtype=np.float64)
    p = np.zeros(n_cols + 1, dtype=int)
    way = np.zeros(n_cols + 1, dtype=int)

    for i in range(1, n_rows + 1):
        p[0] = i
        j0 = 0
        minv = np.full(n_cols + 1, np.inf, dtype=np.float64)
        used = np.zeros(n_cols + 1, dtype=bool)
        while True:
            used[j0] = True
            i0 = p[j0]
            delta = np.inf
            j1 = 0
            row_cost = cost[i0 - 1]
            for j in range(1, n_cols + 1):
                if not used[j]:
                    cur = row_cost[j - 1] - u[i0] - v[j]
                    if cur < minv[j]:
                        minv[j] = cur
                        way[j] = j0
                    if minv[j] < delta:
                        delta = minv[j]
                        j1 = j
            for j in range(n_cols + 1):
                if used[j]:
                    u[p[j]] += delta
                    v[j] -= delta
                else:
                    minv[j] -= delta
            j0 = j1
            if p[j0] == 0:
                break
        while True:
            j1 = way[j0]
            p[j0] = p[j1]
            j0 = j1
            if j0 == 0:
                break

    row_ind = []
    col_ind = []
    for j in range(1, n_cols + 1):
        if p[j] != 0:
            row_ind.append(p[j] - 1)
            col_ind.append(j - 1)

    rows_arr = np.array(row_ind, dtype=int)
    cols_arr = np.array(col_ind, dtype=int)
    if transposed:
        return cols_arr, rows_arr
    return rows_arr, cols_arr


class _KalmanBoxTrack:
    """Single tracked object with a constant-velocity Kalman filter."""

    def __init__(
        self,
        detection: Detection,
        max_history: int = 20,
    ) -> None:
        # State: [cx, cy, area, ratio, vx, vy, va]
        self.x = np.zeros((7, 1), dtype=np.float64)
        self.x[:4] = _bbox_to_z(detection.bbox)

        self.F = np.eye(7, dtype=np.float64)
        self.F[0, 4] = 1.0
        self.F[1, 5] = 1.0
        self.F[2, 6] = 1.0

        self.H = np.zeros((4, 7), dtype=np.float64)
        self.H[0, 0] = 1.0
        self.H[1, 1] = 1.0
        self.H[2, 2] = 1.0
        self.H[3, 3] = 1.0

        self.P = np.eye(7, dtype=np.float64) * 10.0
        self.P[4:, 4:] *= 100.0  # High initial velocity uncertainty

        self.Q = np.eye(7, dtype=np.float64)
        self.Q[4:, 4:] *= 0.05
        self.Q[2, 2] *= 0.1
        self.Q[6, 6] *= 0.01

        self.R = np.eye(4, dtype=np.float64)
        self.R[2, 2] *= 10.0
        self.R[3, 3] *= 10.0

        self.track_id: Optional[int] = None
        self.hits = 1
        self.hit_streak = 1
        self.age = 0
        self.time_since_update = 0

        self.confidence = detection.confidence
        self._class_votes: Counter[str] = Counter({detection.vehicle_type: 1})
        self.history: Deque[Tuple[int, int]] = deque(maxlen=max_history)
        now = datetime.now(timezone.utc)
        self.first_seen_at: datetime = now
        self.last_seen_at: datetime = now
        self._record_centroid(detection.bbox)

    def _record_centroid(self, bbox: Tuple[int, int, int, int]) -> None:
        cx = int(round((bbox[0] + bbox[2]) * 0.5))
        cy = int(round((bbox[1] + bbox[3]) * 0.5))
        self.history.append((cx, cy))

    def predict(self) -> Tuple[int, int, int, int]:
        """Advance Kalman state one step and return predicted bbox."""
        if self.x[2, 0] + self.x[6, 0] <= 0:
            self.x[6, 0] = 0.0
        self.x = self.F @ self.x
        self.P = self.F @ self.P @ self.F.T + self.Q
        self.age += 1
        if self.time_since_update > 0:
            self.hit_streak = 0
        self.time_since_update += 1
        return _x_to_bbox(self.x)

    def update(self, detection: Detection) -> None:
        """Correct Kalman state with matched YOLO detection."""
        z = _bbox_to_z(detection.bbox)
        y = z - (self.H @ self.x)
        S = self.H @ self.P @ self.H.T + self.R
        K = self.P @ self.H.T @ np.linalg.inv(S)
        self.x = self.x + (K @ y)
        I = np.eye(7, dtype=np.float64)
        self.P = (I - K @ self.H) @ self.P

        self.time_since_update = 0
        self.hits += 1
        self.hit_streak += 1
        self.confidence = detection.confidence
        self.last_seen_at = datetime.now(timezone.utc)
        self._class_votes[detection.vehicle_type] += 1
        self._record_centroid(detection.bbox)

    @property
    def vehicle_type(self) -> str:
        return self._class_votes.most_common(1)[0][0]

    @property
    def current_bbox(self) -> Tuple[int, int, int, int]:
        return _x_to_bbox(self.x)


class SortTracker:
    """Assigns and maintains unique tracking IDs for detected vehicles."""

    def __init__(
        self,
        max_age: int = 8,
        min_hits: int = 2,
        iou_threshold: float = 0.20,
        max_history: int = 20,
        max_centroid_distance: float = 65.0,
    ) -> None:
        self.max_age = max_age
        self.min_hits = min_hits
        self.iou_threshold = iou_threshold
        self.max_history = max_history
        self.max_centroid_distance = max_centroid_distance
        self._tracks: List[_KalmanBoxTrack] = []
        self._next_id = 1
        self._frame_count = 0

    @property
    def total_unique_ids(self) -> int:
        return self._next_id - 1

    def update(self, detections: List[Detection]) -> List[TrackedVehicle]:
        """Update tracker with detections from a processed frame."""
        self._frame_count += 1

        predicted_boxes: List[Tuple[int, int, int, int]] = []
        valid_tracks: List[_KalmanBoxTrack] = []
        for trk in self._tracks:
            bbox = trk.predict()
            if not np.any(np.isnan(trk.x)):
                predicted_boxes.append(bbox)
                valid_tracks.append(trk)
        self._tracks = valid_tracks

        det_boxes = (
            np.array([d.bbox for d in detections], dtype=np.float64)
            if detections
            else np.empty((0, 4), dtype=np.float64)
        )
        trk_boxes = (
            np.array(predicted_boxes, dtype=np.float64)
            if predicted_boxes
            else np.empty((0, 4), dtype=np.float64)
        )

        matched, unmatched_dets, _ = self._associate(det_boxes, trk_boxes)

        for det_idx, trk_idx in matched:
            trk = self._tracks[trk_idx]
            trk.update(detections[det_idx])
            if trk.track_id is None and (trk.hits >= self.min_hits or self._frame_count <= self.min_hits):
                trk.track_id = self._next_id
                self._next_id += 1

        for det_idx in unmatched_dets:
            new_trk = _KalmanBoxTrack(detections[det_idx], max_history=self.max_history)
            if self.min_hits <= 1 or self._frame_count <= self.min_hits:
                new_trk.track_id = self._next_id
                self._next_id += 1
            self._tracks.append(new_trk)

        # Prune expired tracks
        self._tracks = [t for t in self._tracks if t.time_since_update <= self.max_age]

        return self.active_tracks()

    def active_tracks(self) -> List[TrackedVehicle]:
        """Return currently confirmed tracks (including temporarily occluded ones within max_age)."""
        results: List[TrackedVehicle] = []
        for trk in self._tracks:
            if trk.track_id is None:
                continue
            bbox = trk.current_bbox
            cx = int(round((bbox[0] + bbox[2]) * 0.5))
            cy = int(round((bbox[1] + bbox[3]) * 0.5))
            results.append(
                TrackedVehicle(
                    track_id=trk.track_id,
                    bbox=bbox,
                    vehicle_type=trk.vehicle_type,
                    confidence=trk.confidence,
                    centroid=(cx, cy),
                    history=list(trk.history),
                    time_since_update=trk.time_since_update,
                    first_seen_at=trk.first_seen_at,
                    last_seen_at=trk.last_seen_at,
                )
            )
        return results

    def _associate(
        self,
        det_boxes: np.ndarray,
        trk_boxes: np.ndarray,
    ) -> Tuple[List[Tuple[int, int]], List[int], List[int]]:
        if len(trk_boxes) == 0:
            return [], list(range(len(det_boxes))), []
        if len(det_boxes) == 0:
            return [], [], list(range(len(trk_boxes)))

        iou_matrix = _compute_iou_matrix(det_boxes, trk_boxes)
        row_ind, col_ind = _linear_sum_assignment(-iou_matrix)

        matched: List[Tuple[int, int]] = []
        matched_dets = set()
        matched_trks = set()
        for r, c in zip(row_ind, col_ind):
            if iou_matrix[r, c] >= self.iou_threshold:
                matched.append((int(r), int(c)))
                matched_dets.add(int(r))
                matched_trks.add(int(c))

        unmatched_dets = [i for i in range(len(det_boxes)) if i not in matched_dets]
        unmatched_trks = [j for j in range(len(trk_boxes)) if j not in matched_trks]

        # Secondary centroid-distance fallback to prevent duplicate IDs on fast-moving vehicles
        if unmatched_dets and unmatched_trks and self.max_centroid_distance > 0:
            det_centers = np.column_stack(
                [(det_boxes[unmatched_dets, 0] + det_boxes[unmatched_dets, 2]) * 0.5,
                 (det_boxes[unmatched_dets, 1] + det_boxes[unmatched_dets, 3]) * 0.5]
            )
            trk_centers = np.column_stack(
                [(trk_boxes[unmatched_trks, 0] + trk_boxes[unmatched_trks, 2]) * 0.5,
                 (trk_boxes[unmatched_trks, 1] + trk_boxes[unmatched_trks, 3]) * 0.5]
            )
            dist_mat = np.linalg.norm(det_centers[:, None, :] - trk_centers[None, :, :], axis=2)
            r_ind, c_ind = _linear_sum_assignment(dist_mat)
            for r, c in zip(r_ind, c_ind):
                if dist_mat[r, c] <= self.max_centroid_distance:
                    d_idx = unmatched_dets[int(r)]
                    t_idx = unmatched_trks[int(c)]
                    matched.append((d_idx, t_idx))
                    matched_dets.add(d_idx)
                    matched_trks.add(t_idx)

            unmatched_dets = [i for i in range(len(det_boxes)) if i not in matched_dets]
            unmatched_trks = [j for j in range(len(trk_boxes)) if j not in matched_trks]

        return matched, unmatched_dets, unmatched_trks
