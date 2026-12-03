"""Optional FFmpeg pipe publisher for pushing annotated frames to MediaMTX RTSP."""

import logging
from pathlib import Path
import shutil
import subprocess
from typing import Optional

import numpy as np

logger = logging.getLogger(__name__)


def find_ffmpeg_executable() -> Optional[str]:
    """Locate ffmpeg in PATH or WinGet Packages folder."""
    found = shutil.which("ffmpeg")
    if found:
        return found

    local_app = Path.home() / "AppData" / "Local" / "Microsoft" / "WinGet" / "Packages"
    if local_app.exists():
        matches = list(local_app.glob("Gyan.FFmpeg*/*/bin/ffmpeg.exe"))
        if matches:
            return str(matches[0])
    return None


class RtspFramePublisher:
    """Pipes BGR frames to FFmpeg to publish an annotated RTSP stream."""

    def __init__(self, rtsp_url: str, width: int, height: int, fps: int = 10) -> None:
        self.rtsp_url = rtsp_url
        self.width = width
        self.height = height
        self.fps = fps
        self.proc: Optional[subprocess.Popen] = None

    def start(self) -> bool:
        ffmpeg_exe = find_ffmpeg_executable()
        if not ffmpeg_exe:
            logger.warning("ffmpeg not found; --publish-annotated disabled.")
            return False

        cmd = [
            ffmpeg_exe,
            "-y",
            "-f",
            "rawvideo",
            "-vcodec",
            "rawvideo",
            "-pix_fmt",
            "bgr24",
            "-s",
            f"{self.width}x{self.height}",
            "-r",
            str(self.fps),
            "-i",
            "-",
            "-c:v",
            "libx264",
            "-preset",
            "ultrafast",
            "-tune",
            "zerolatency",
            "-pix_fmt",
            "yuv420p",
            "-f",
            "rtsp",
            "-rtsp_transport",
            "tcp",
            self.rtsp_url,
        ]
        try:
            self.proc = subprocess.Popen(
                cmd,
                stdin=subprocess.PIPE,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            logger.info("Publishing annotated stream to: %s", self.rtsp_url)
            return True
        except Exception as exc:
            logger.warning("Failed to start annotated RTSP publisher: %s", exc)
            self.proc = None
            return False

    def write(self, frame: np.ndarray) -> None:
        if self.proc is None or self.proc.stdin is None:
            return
        if self.proc.poll() is not None:
            return
        try:
            self.proc.stdin.write(frame.tobytes())
        except BrokenPipeError:
            logger.warning("Annotated RTSP FFmpeg pipe closed.")
            self.close()

    def close(self) -> None:
        if self.proc is not None:
            try:
                if self.proc.stdin:
                    self.proc.stdin.close()
                self.proc.wait(timeout=3)
            except Exception:
                self.proc.kill()
            finally:
                self.proc = None
