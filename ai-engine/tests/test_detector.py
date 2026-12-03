"""Unit tests for VehicleDetector COCO class mapping & two-wheeler thresholds (Phase 5)."""

from pathlib import Path
import sys
import unittest

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "cpu-pipeline"))

from config import load_config
from detector import VehicleDetector


class TestVehicleDetector(unittest.TestCase):
    def test_maps_all_coco_vehicle_classes_including_two_wheelers(self) -> None:
        cfg = load_config()
        detector = VehicleDetector(
            model_path=cfg.model_path,
            vehicle_classes=cfg.vehicle_classes,
            confidence_threshold=cfg.confidence_threshold,
            class_thresholds=cfg.class_thresholds,
            load_model=False,
        )

        boxes = np.array(
            [
                [10, 10, 50, 60],    # Bicycle (cls=1) @ 0.29 -> kept (>= 0.28)
                [60, 10, 110, 70],   # Motorcycle (cls=3) @ 0.30 -> kept (>= 0.28)
                [120, 10, 220, 90],  # Car (cls=2) @ 0.30 -> filtered (< 0.35)
                [230, 10, 340, 95],  # Car (cls=2) @ 0.65 -> kept
                [350, 10, 500, 130], # Bus (cls=5) @ 0.55 -> kept
                [10, 150, 180, 280], # Truck (cls=7) @ 0.52 -> kept
                [400, 150, 440, 260],# Person (cls=0) @ 0.95 -> ignored
            ],
            dtype=np.float32,
        )
        confs = np.array([0.29, 0.30, 0.30, 0.65, 0.55, 0.52, 0.95], dtype=np.float32)
        clss = np.array([1, 3, 2, 2, 5, 7, 0], dtype=int)

        dets = detector.filter_boxes(boxes, confs, clss)
        types = [d.vehicle_type for d in dets]
        self.assertEqual(types, ["Bicycle", "Motorcycle", "Car", "Bus", "Truck"])


if __name__ == "__main__":
    unittest.main()
