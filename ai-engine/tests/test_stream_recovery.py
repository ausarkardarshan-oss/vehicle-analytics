"""Unit tests for RTSP stream interruption recovery (Phase 9)."""

from pathlib import Path
import sys
import unittest
from unittest.mock import patch

import numpy as np

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "cpu-pipeline"))

from stream_reader import StreamReader


class _FakeCapture:
    def __init__(self, fail_after: int = 2) -> None:
        self.fail_after = fail_after
        self.calls = 0
        self.released = False

    def isOpened(self) -> bool:
        return not self.released

    def set(self, *_args) -> None:
        pass

    def read(self):
        self.calls += 1
        if self.calls <= self.fail_after:
            return True, np.zeros((10, 10, 3), dtype=np.uint8)
        return False, None

    def release(self) -> None:
        self.released = True


class TestStreamRecovery(unittest.TestCase):
    def test_rtsp_reader_reconnects_after_consecutive_failures(self) -> None:
        caps = [_FakeCapture(fail_after=1), _FakeCapture(fail_after=5)]

        with patch("stream_reader.cv2.VideoCapture", side_effect=caps), patch(
            "stream_reader.time.sleep"
        ):
            reader = StreamReader(
                source="rtsp://localhost:8554/traffic",
                reconnect_delay=0.1,
                max_reconnect_delay=0.2,
                failure_threshold=2,
            )
            self.assertTrue(reader.open())

            ok1, frame1 = reader.read_frame()
            self.assertTrue(ok1)
            self.assertIsNotNone(frame1)

            # Trigger 2 consecutive failures -> should automatically reconnect to second capture
            ok2, _ = reader.read_frame()
            self.assertFalse(ok2)
            ok3, _ = reader.read_frame()
            self.assertFalse(ok3)

            # Next read comes from recovered second capture
            ok4, frame4 = reader.read_frame()
            self.assertTrue(ok4)
            self.assertIsNotNone(frame4)
            reader.release()


if __name__ == "__main__":
    unittest.main()
