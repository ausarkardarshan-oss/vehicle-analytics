"""Unit tests for Phase 6 label formatting, non-overlapping boxes, and snapshots."""

from datetime import datetime, timezone
from pathlib import Path
import shutil
import sys
import tempfile
import unittest

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "cpu-pipeline"))

from overlay import _choose_label_rect, _rects_overlap, draw_analytics_frame, format_vehicle_label
from snapshot_manager import SnapshotManager
from tracker import TrackedVehicle


class TestOverlayAndSnapshots(unittest.TestCase):
    def test_label_format_and_non_overlapping_rects(self) -> None:
        self.assertEqual(
            format_vehicle_label("Car", 12, "White", 0.92),
            "Car | ID: 12 | White | 92%",
        )

        occupied = []
        r1 = _choose_label_rect((100, 100, 220, 180), 140, 14, 640, 360, occupied)
        occupied.append(r1)
        r2 = _choose_label_rect((105, 102, 225, 182), 140, 14, 640, 360, occupied)
        self.assertFalse(_rects_overlap(r1, r2))

        now = datetime.now(timezone.utc)
        frame = np.zeros((360, 640, 3), dtype=np.uint8)
        tracks = [
            TrackedVehicle(12, (100, 100, 220, 180), "Car", 0.92, (160, 140), [(160, 140)], 0, now, now),
            TrackedVehicle(15, (110, 105, 180, 175), "Motorcycle", 0.87, (145, 140), [(145, 140)], 0, now, now),
        ]
        rendered = draw_analytics_frame(frame, tracks, {12: "White", 15: "Black"}, None, 10.0)
        self.assertEqual(rendered.shape, (360, 640, 3))

    def test_snapshot_save_and_retention_pruning(self) -> None:
        tmp = Path(tempfile.mkdtemp(prefix="va-snap-"))
        try:
            mgr = SnapshotManager(snapshot_dir=tmp, max_files=10, retention_days=7)
            frame = np.full((240, 320, 3), 120, dtype=np.uint8)
            for idx in range(1, 13):
                fn = mgr.save_vehicle_snapshot(
                    frame,
                    (40, 40, 160, 160),
                    "sess-abc",
                    idx,
                    f"Car | ID: {idx} | Silver | 90%",
                )
                self.assertIsNotNone(fn)

            saved_files = list(tmp.glob("*.jpg"))
            self.assertEqual(len(saved_files), 10)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
