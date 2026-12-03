"""HSV-based vehicle color estimation with inner-ROI cropping and temporal smoothing.

Note:
    Color classification from compressed video frames is an estimate and may be
    affected by ambient lighting, shadows, specular glare, night conditions,
    white balance, and video compression quality. It is not guaranteed ground truth.
"""

from collections import Counter, defaultdict, deque
from typing import Deque, Dict, Tuple

import cv2
import numpy as np

VALID_COLORS = (
    "White",
    "Black",
    "Gray",
    "Silver",
    "Red",
    "Blue",
    "Green",
    "Yellow",
    "Brown",
    "Other",
)


class VehicleColorClassifier:
    """Classifies vehicle color from an inner crop of its bounding box."""

    def __init__(
        self,
        crop_margin_x: float = 0.22,
        crop_margin_y: float = 0.20,
        min_chromatic_ratio: float = 0.22,
        chromatic_sat_threshold: int = 52,
        chromatic_val_threshold: int = 40,
        smoothing_window: int = 12,
    ) -> None:
        self.crop_margin_x = crop_margin_x
        self.crop_margin_y = crop_margin_y
        self.min_chromatic_ratio = min_chromatic_ratio
        self.chromatic_sat_threshold = chromatic_sat_threshold
        self.chromatic_val_threshold = chromatic_val_threshold
        self._track_votes: Dict[int, Deque[str]] = defaultdict(
            lambda: deque(maxlen=smoothing_window)
        )

    def extract_inner_roi(
        self, frame: np.ndarray, bbox: Tuple[int, int, int, int]
    ) -> np.ndarray:
        """Crop central vehicle body region to exclude surrounding road/background."""
        h_img, w_img = frame.shape[:2]
        x1, y1, x2, y2 = bbox
        x1 = max(0, min(x1, w_img - 1))
        y1 = max(0, min(y1, h_img - 1))
        x2 = max(x1 + 1, min(x2, w_img))
        y2 = max(y1 + 1, min(y2, h_img))

        bw = x2 - x1
        bh = y2 - y1
        dx = int(bw * self.crop_margin_x)
        dy = int(bh * self.crop_margin_y)

        ix1 = min(x2 - 1, x1 + dx)
        ix2 = max(ix1 + 1, x2 - dx)
        iy1 = min(y2 - 1, y1 + dy)
        iy2 = max(iy1 + 1, y2 - dy)
        return frame[iy1:iy2, ix1:ix2]

    def classify_roi(self, roi_bgr: np.ndarray) -> str:
        """Estimate color category from a BGR vehicle body ROI."""
        if roi_bgr.size == 0:
            return "Other"

        roi = cv2.resize(roi_bgr, (32, 32), interpolation=cv2.INTER_AREA)
        roi = cv2.GaussianBlur(roi, (3, 3), 0)
        hsv = cv2.cvtColor(roi, cv2.COLOR_BGR2HSV)

        h_ch = hsv[:, :, 0].ravel()
        s_ch = hsv[:, :, 1].ravel()
        v_ch = hsv[:, :, 2].ravel()

        chromatic_mask = (s_ch >= self.chromatic_sat_threshold) & (
            v_ch >= self.chromatic_val_threshold
        )
        chromatic_ratio = float(np.mean(chromatic_mask))

        if chromatic_ratio >= self.min_chromatic_ratio:
            return self._classify_chromatic_hues(h_ch[chromatic_mask], v_ch[chromatic_mask])

        return self._classify_achromatic(v_ch[~chromatic_mask] if np.any(~chromatic_mask) else v_ch)

    def _classify_chromatic_hues(self, hues: np.ndarray, values: np.ndarray) -> str:
        """Map dominant OpenCV HSV hue (0..179) & value to standardized chromatic color."""
        if hues.size == 0:
            return "Other"

        counts = {
            "Red": int(np.sum((hues <= 7) | (hues >= 165))),
            "Brown": int(np.sum((hues >= 8) & (hues <= 21) & (values < 165))),
            "Yellow": int(np.sum((hues >= 18) & (hues <= 34) & (values >= 155))),
            "Green": int(np.sum((hues >= 35) & (hues <= 85))),
            "Blue": int(np.sum((hues >= 95) & (hues <= 135))),
        }
        best_color, best_count = max(counts.items(), key=lambda kv: kv[1])
        if best_count / float(hues.size) >= 0.45:
            return best_color
        return "Other"

    def _classify_achromatic(self, values: np.ndarray) -> str:
        """Classify White / Silver / Gray / Black using upper-body brightness."""
        if values.size == 0:
            return "Other"

        v_ref = float(np.percentile(values, 70))
        if v_ref >= 195.0:
            return "White"
        if v_ref >= 135.0:
            return "Silver"
        if v_ref >= 65.0:
            return "Gray"
        return "Black"

    def classify_track(
        self, frame: np.ndarray, track_id: int, bbox: Tuple[int, int, int, int]
    ) -> str:
        """Estimate color for a tracked vehicle with multi-frame majority voting."""
        roi = self.extract_inner_roi(frame, bbox)
        estimate = self.classify_roi(roi)
        votes = self._track_votes[track_id]
        votes.append(estimate)
        return Counter(votes).most_common(1)[0][0]
