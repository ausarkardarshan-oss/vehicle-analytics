"""Unit tests for HSV vehicle color classification (Phase 4)."""

from pathlib import Path
import sys
import unittest

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "cpu-pipeline"))

from color_classifier import VALID_COLORS, VehicleColorClassifier


def _solid_bgr(b: int, g: int, r: int, size: int = 80) -> np.ndarray:
    img = np.zeros((size, size, 3), dtype=np.uint8)
    img[:, :] = (b, g, r)
    return img


class TestVehicleColorClassifier(unittest.TestCase):
    def setUp(self) -> None:
        self.clf = VehicleColorClassifier()

    def test_classifies_standard_vehicle_colors(self) -> None:
        cases = {
            "White": (235, 235, 235),
            "Silver": (165, 165, 165),
            "Gray": (100, 100, 100),
            "Black": (25, 25, 25),
            "Red": (30, 30, 210),
            "Brown": (35, 65, 115),
            "Blue": (210, 80, 30),
            "Green": (40, 175, 45),
            "Yellow": (30, 215, 225),
            "Other": (200, 50, 170),  # Magenta/purple -> Other
        }
        for expected, bgr in cases.items():
            img = _solid_bgr(*bgr)
            result = self.clf.classify_roi(img)
            self.assertIn(result, VALID_COLORS)
            self.assertEqual(result, expected, f"Failed for BGR={bgr}")

    def test_inner_crop_ignores_asphalt_border(self) -> None:
        # Gray asphalt background surrounding a bright Red vehicle center
        frame = _solid_bgr(110, 110, 110, size=100)
        frame[20:80, 20:80] = (25, 25, 215)  # Red inner body
        color = self.clf.classify_track(frame, track_id=1, bbox=(5, 5, 95, 95))
        self.assertEqual(color, "Red")

    def test_temporal_smoothing_stabilizes_noisy_frame(self) -> None:
        blue = _solid_bgr(210, 80, 30)
        noisy_gray = _solid_bgr(110, 110, 110)
        self.clf.classify_track(blue, track_id=7, bbox=(0, 0, 80, 80))
        self.clf.classify_track(blue, track_id=7, bbox=(0, 0, 80, 80))
        smoothed = self.clf.classify_track(noisy_gray, track_id=7, bbox=(0, 0, 80, 80))
        self.assertEqual(smoothed, "Blue")


if __name__ == "__main__":
    unittest.main()
