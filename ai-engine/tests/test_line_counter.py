"""Unit tests for VirtualLineCounter (Phase 5)."""

from datetime import datetime, timezone
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "cpu-pipeline"))

from line_counter import VirtualLineCounter
from tracker import TrackedVehicle


def _make_track(track_id: int, cx: int, cy: int, vtype: str = "Car") -> TrackedVehicle:
    now = datetime.now(timezone.utc)
    return TrackedVehicle(
        track_id=track_id,
        bbox=(cx - 30, cy - 20, cx + 30, cy + 20),
        vehicle_type=vtype,
        confidence=0.90,
        centroid=(cx, cy),
        history=[(cx, cy)],
        time_since_update=0,
        first_seen_at=now,
        last_seen_at=now,
    )


class TestVirtualLineCounter(unittest.TestCase):
    def test_incoming_and_outgoing_crossings(self) -> None:
        # Horizontal line at y = 180 on a 640x360 frame
        counter = VirtualLineCounter((0.0, 0.5), (1.0, 0.5), 640, 360, incoming_side="positive")
        colors = {1: "White", 2: "Red"}

        # Frame 1: Track 1 above line (y=150), Track 2 below line (y=210)
        ev1 = counter.update([_make_track(1, 200, 150), _make_track(2, 420, 210, "Truck")], colors)
        self.assertEqual(ev1, [])

        # Frame 2: Track 1 moves downward across y=180 (Incoming); Track 2 moves upward (Outgoing)
        ev2 = counter.update([_make_track(1, 200, 205), _make_track(2, 420, 160, "Truck")], colors)
        self.assertEqual(len(ev2), 2)
        by_id = {e.tracking_id: e for e in ev2}
        self.assertEqual(by_id[1].direction, "Incoming")
        self.assertEqual(by_id[1].vehicle_color, "White")
        self.assertEqual(by_id[2].direction, "Outgoing")
        self.assertEqual(by_id[2].vehicle_type, "Truck")
        self.assertEqual(counter.incoming_count, 1)
        self.assertEqual(counter.outgoing_count, 1)
        self.assertEqual(counter.total_count, 2)

    def test_prevents_duplicate_counting_on_oscillation(self) -> None:
        counter = VirtualLineCounter((0.0, 0.5), (1.0, 0.5), 640, 360)
        colors = {5: "Blue"}
        counter.update([_make_track(5, 300, 160)], colors)
        ev_cross = counter.update([_make_track(5, 300, 195)], colors)
        self.assertEqual(len(ev_cross), 1)

        # Jitter back and forth across the line: must NOT emit a second event
        ev_back = counter.update([_make_track(5, 300, 170)], colors)
        ev_again = counter.update([_make_track(5, 300, 200)], colors)
        self.assertEqual(ev_back, [])
        self.assertEqual(ev_again, [])
        self.assertEqual(counter.total_count, 1)

    def test_ignores_crossing_outside_finite_line_segment(self) -> None:
        # Short segment covering only center half of width: x in [160, 480]
        counter = VirtualLineCounter((0.25, 0.5), (0.75, 0.5), 640, 360)
        colors = {9: "Black"}
        counter.update([_make_track(9, 80, 150)], colors)
        ev = counter.update([_make_track(9, 80, 210)], colors)
        self.assertEqual(ev, [])
        self.assertEqual(counter.total_count, 0)

    def test_diagonal_line_crossing(self) -> None:
        counter = VirtualLineCounter((0.2, 0.3), (0.8, 0.7), 640, 360)
        colors = {3: "Silver"}
        counter.update([_make_track(3, 320, 120)], colors)
        ev = counter.update([_make_track(3, 320, 230)], colors)
        self.assertEqual(len(ev), 1)
        self.assertEqual(ev[0].direction, "Incoming")


if __name__ == "__main__":
    unittest.main()
