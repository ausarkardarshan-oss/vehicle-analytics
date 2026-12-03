"""Per-event vehicle snapshot writer with configurable retention cleanup."""

import logging
import os
from pathlib import Path
import time
from typing import Optional, Tuple

import cv2
import numpy as np

logger = logging.getLogger(__name__)


class SnapshotManager:
    """Captures one JPEG snapshot per vehicle crossing event with retention pruning."""

    def __init__(
        self,
        snapshot_dir: Optional[Path] = None,
        max_files: Optional[int] = None,
        retention_days: Optional[int] = None,
    ) -> None:
        default_dir = Path(__file__).resolve().parents[2] / "data" / "snapshots"
        self.snapshot_dir = Path(
            snapshot_dir or os.getenv("SNAPSHOT_DIR", str(default_dir))
        )
        self.snapshot_dir.mkdir(parents=True, exist_ok=True)
        self.max_files = max(
            10, int(max_files if max_files is not None else os.getenv("MAX_SNAPSHOT_FILES", "500"))
        )
        self.retention_days = max(
            1,
            int(
                retention_days
                if retention_days is not None
                else os.getenv("SNAPSHOT_RETENTION_DAYS", "7")
            ),
        )

    def save_vehicle_snapshot(
        self,
        frame: np.ndarray,
        bbox: Tuple[int, int, int, int],
        session_id: str,
        tracking_id: int,
        label: str = "",
    ) -> Optional[str]:
        """Save a padded vehicle crop JPEG and return its relative filename."""
        h_img, w_img = frame.shape[:2]
        x1, y1, x2, y2 = bbox
        pad_x = max(12, int((x2 - x1) * 0.20))
        pad_y = max(12, int((y2 - y1) * 0.20))

        cx1 = max(0, x1 - pad_x)
        cy1 = max(0, y1 - pad_y)
        cx2 = min(w_img, x2 + pad_x)
        cy2 = min(h_img, y2 + pad_y)
        if cx2 <= cx1 or cy2 <= cy1:
            return None

        crop = frame[cy1:cy2, cx1:cx2].copy()
        if crop.shape[1] < 240:
            scale = 240.0 / float(crop.shape[1])
            new_h = max(60, int(round(crop.shape[0] * scale)))
            crop = cv2.resize(crop, (240, new_h), interpolation=cv2.INTER_CUBIC)

        if label:
            cv2.rectangle(crop, (0, 0), (crop.shape[1], 24), (15, 23, 42), -1)
            cv2.putText(
                crop,
                label,
                (6, 16),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.42,
                (241, 245, 249),
                1,
                cv2.LINE_AA,
            )

        safe_session = "".join(c for c in session_id if c.isalnum() or c in "-_")
        filename = f"{safe_session}_track_{int(tracking_id)}.jpg"
        out_path = self.snapshot_dir / filename
        ok = cv2.imwrite(str(out_path), crop, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
        if not ok:
            logger.warning("Failed to save snapshot: %s", filename)
            return None

        self.enforce_retention()
        return filename

    def enforce_retention(self) -> int:
        """Delete snapshots older than retention_days or exceeding max_files."""
        removed = 0
        now = time.time()
        max_age_sec = self.retention_days * 86400

        files = sorted(
            self.snapshot_dir.glob("*.jpg"),
            key=lambda p: p.stat().st_mtime,
        )

        remaining = []
        for path in files:
            try:
                age = now - path.stat().st_mtime
                if age > max_age_sec:
                    path.unlink(missing_ok=True)
                    removed += 1
                else:
                    remaining.append(path)
            except OSError:
                continue

        while len(remaining) > self.max_files:
            oldest = remaining.pop(0)
            try:
                oldest.unlink(missing_ok=True)
                removed += 1
            except OSError:
                pass
        return removed
