"""Unit tests for the pure-NumPy SORT tracker (Phase 3)."""

from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "cpu-pipeline"))

from detector import Detection
from tracker import SortTracker


class TestSortTracker(unittest.TestCase):
    def test_maintains_consistent_id_across_movement(self) -> None:
        tracker = SortTracker(max_age=4, min_hits=2, iou_threshold=0.2)
        ids = []
        for step in range(6):
            x = 100 + step * 15
            det = Detection(bbox=(x, 100, x + 80, 160), class_id=2, vehicle_type="Car", confidence=0.9)
            tracks = tracker.update([det])
            self.assertEqual(len(tracks), 1)
            ids.append(tracks[0].track_id)

        self.assertEqual(len(set(ids)), 1)
        self.assertEqual(tracker.total_unique_ids, 1)

    def test_recovers_same_id_after_temporary_detection_loss(self) -> None:
        tracker = SortTracker(max_age=5, min_hits=2, iou_threshold=0.2)
        t1 = tracker.update([Detection((50, 80, 130, 140), 2, "Car", 0.88)])
        t2 = tracker.update([Detection((65, 80, 145, 140), 2, "Car", 0.89)])
        original_id = t2[0].track_id
        self.assertEqual(t1[0].track_id, original_id)

        # Temporary 2-frame detection dropout (Kalman prediction keeps track alive)
        lost1 = tracker.update([])
        lost2 = tracker.update([])
        self.assertEqual(len(lost1), 1)
        self.assertEqual(lost2[0].track_id, original_id)
        self.assertEqual(lost2[0].time_since_update, 2)

        # Detection returns near predicted position
        recovered = tracker.update([Detection((110, 80, 190, 140), 2, "Car", 0.91)])
        self.assertEqual(len(recovered), 1)
        self.assertEqual(recovered[0].track_id, original_id)
        self.assertEqual(recovered[0].time_since_update, 0)
        self.assertEqual(tracker.total_unique_ids, 1)

    def test_distinct_ids_for_two_vehicles_and_noise_filtered(self) -> None:
        tracker = SortTracker(max_age=3, min_hits=2, iou_threshold=0.2)
        # Warm up past min_hits window
        for step in range(4):
            d1 = Detection((40 + step * 10, 40, 110 + step * 10, 100), 2, "Car", 0.85)
            d2 = Detection((300, 200 + step * 10, 380, 260 + step * 10), 7, "Truck", 0.80)
            tracks = tracker.update([d1, d2])

        self.assertEqual(len(tracks), 2)
        self.assertEqual(tracker.total_unique_ids, 2)

        # Single-frame false positive should NOT be confirmed as a track ID when min_hits=2
        d1 = Detection((80, 40, 150, 100), 2, "Car", 0.85)
        d2 = Detection((300, 240, 380, 300), 7, "Truck", 0.80)
        noise = Detection((500, 10, 540, 40), 2, "Car", 0.42)
        tracks_with_noise = tracker.update([d1, d2, noise])
        self.assertEqual(len(tracks_with_noise), 2)
        self.assertEqual(tracker.total_unique_ids, 2)


if __name__ == "__main__":
    unittest.main()
