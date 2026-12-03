"""Resilient RTSP and video file stream reader using OpenCV."""

import logging
import os
import time
from typing import Optional, Tuple

import cv2
import numpy as np

logger = logging.getLogger(__name__)


class StreamReader:
    """Reads video frames from RTSP or file sources with automatic reconnection."""

    def __init__(
        self,
        source: str,
        rtsp_transport: str = "tcp",
        reconnect_delay: float = 2.0,
        max_reconnect_delay: float = 15.0,
        failure_threshold: int = 10,
    ) -> None:
        self.source = source
        self.is_rtsp = source.lower().startswith("rtsp://")
        self.rtsp_transport = rtsp_transport
        self.reconnect_delay = reconnect_delay
        self.max_reconnect_delay = max_reconnect_delay
        self.failure_threshold = failure_threshold
        self.cap: Optional[cv2.VideoCapture] = None
        self._current_delay = reconnect_delay
        self._consecutive_failures = 0

    def open(self) -> bool:
        """Open the video capture stream."""
        self.release()
        if self.is_rtsp:
            os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = f"rtsp_transport;{self.rtsp_transport}"
            self.cap = cv2.VideoCapture(self.source, cv2.CAP_FFMPEG)
        else:
            self.cap = cv2.VideoCapture(self.source)

        if self.cap and self.cap.isOpened():
            self.cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
            self._current_delay = self.reconnect_delay
            self._consecutive_failures = 0
            logger.info("Connected to video source: %s", self.source)
            return True

        logger.warning("Failed to open video source: %s", self.source)
        return False

    def read_frame(self) -> Tuple[bool, Optional[np.ndarray]]:
        """Read a single frame; reconnect automatically if an RTSP stream drops."""
        if self.cap is None or not self.cap.isOpened():
            if not self._reconnect():
                return False, None

        assert self.cap is not None
        ok, frame = self.cap.read()
        if ok and frame is not None:
            self._consecutive_failures = 0
            return True, frame

        if not self.is_rtsp:
            # End of local file
            return False, None

        self._consecutive_failures += 1
        if self._consecutive_failures >= self.failure_threshold:
            logger.warning(
                "RTSP stream lost (%d consecutive read failures). Reconnecting...",
                self._consecutive_failures,
            )
            self._reconnect()
        return False, None

    def _reconnect(self) -> bool:
        """Attempt reconnection with exponential backoff."""
        logger.info("Waiting %.1fs before reconnecting to %s...", self._current_delay, self.source)
        time.sleep(self._current_delay)
        self._current_delay = min(self._current_delay * 1.5, self.max_reconnect_delay)
        return self.open()

    def release(self) -> None:
        """Release underlying VideoCapture handle."""
        if self.cap is not None:
            self.cap.release()
            self.cap = None
