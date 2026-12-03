"""Unit tests for AsyncDatabaseWriter (Phase 6)."""

from datetime import datetime, timezone
from pathlib import Path
import sys
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "cpu-pipeline"))

from db_writer import AsyncDatabaseWriter, INSERT_EVENT_SQL
from line_counter import VehicleCrossingEvent


class _FakeCursor:
    def __init__(self, executed: list) -> None:
        self._executed = executed

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        return False

    def execute(self, sql: str, params: tuple) -> None:
        self._executed.append((sql, params))


class _FakeConn:
    def __init__(self, executed: list) -> None:
        self._executed = executed
        self.closed = False

    def cursor(self):
        return _FakeCursor(self._executed)

    def close(self) -> None:
        self.closed = True


class TestAsyncDatabaseWriter(unittest.TestCase):
    def test_enqueues_and_flushes_parameterized_events(self) -> None:
        executed = []
        fake_conn = _FakeConn(executed)
        writer = AsyncDatabaseWriter(
            dsn="fake",
            session_id="sess-test-1",
            source_mode="cpu-yolo",
            connect_fn=lambda _dsn: fake_conn,
        )
        writer.start()

        ev = VehicleCrossingEvent(
            tracking_id=12,
            vehicle_type="Car",
            vehicle_color="Silver",
            direction="Incoming",
            confidence=0.875,
            event_timestamp=datetime(2026, 12, 3, 10, 0, 0, tzinfo=timezone.utc),
            first_seen_at=datetime(2026, 12, 3, 9, 59, 55, tzinfo=timezone.utc),
            last_seen_at=datetime(2026, 12, 3, 10, 0, 0, tzinfo=timezone.utc),
            snapshot_filename="sess-test-1_track_12.jpg",
        )
        self.assertTrue(writer.enqueue(ev))
        writer.close(timeout=3.0)

        self.assertEqual(writer.inserted_count, 1)
        self.assertEqual(writer.failed_count, 0)
        self.assertTrue(fake_conn.closed)
        self.assertEqual(len(executed), 1)
        sql, params = executed[0]
        self.assertEqual(sql, INSERT_EVENT_SQL)
        self.assertEqual(params[0], "sess-test-1")
        self.assertEqual(params[1], 12)
        self.assertEqual(params[2], "Car")
        self.assertEqual(params[3], "Silver")
        self.assertEqual(params[4], "Incoming")
        self.assertEqual(params[5], 0.875)
        self.assertEqual(params[6], "cpu-yolo")
        self.assertEqual(params[9], "sess-test-1_track_12.jpg")


if __name__ == "__main__":
    unittest.main()
