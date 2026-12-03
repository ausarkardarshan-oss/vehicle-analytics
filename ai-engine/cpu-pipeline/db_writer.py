"""Asynchronous PostgreSQL event writer so video processing never blocks on DB I/O."""

import logging
import queue
import threading
import time
from typing import Callable, Optional

import psycopg

from line_counter import VehicleCrossingEvent

logger = logging.getLogger(__name__)

INSERT_EVENT_SQL = """
INSERT INTO vehicle_events (
    session_id,
    tracking_id,
    vehicle_type,
    vehicle_color,
    direction,
    confidence,
    source_mode,
    first_seen_at,
    last_seen_at,
    snapshot_filename,
    event_timestamp
)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
ON CONFLICT (session_id, tracking_id, direction) DO NOTHING;
"""

UPSERT_SESSION_SQL = """
INSERT INTO analysis_sessions (
    session_id,
    video_id,
    video_filename,
    source_mode,
    status,
    duration_sec,
    total_frames,
    processed_frames,
    unique_tracked_ids,
    crossed_count,
    started_at,
    ended_at,
    error_message
)
VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
ON CONFLICT (session_id) DO UPDATE SET
    status = EXCLUDED.status,
    duration_sec = EXCLUDED.duration_sec,
    total_frames = EXCLUDED.total_frames,
    processed_frames = EXCLUDED.processed_frames,
    unique_tracked_ids = EXCLUDED.unique_tracked_ids,
    crossed_count = EXCLUDED.crossed_count,
    ended_at = EXCLUDED.ended_at,
    error_message = EXCLUDED.error_message;
"""


class AsyncDatabaseWriter:
    """Queues crossing events and persists them asynchronously on a worker thread."""

    def __init__(
        self,
        dsn: str,
        session_id: str,
        source_mode: str = "cpu-yolo",
        max_queue_size: int = 1000,
        connect_fn: Optional[Callable[[str], object]] = None,
    ) -> None:
        self.dsn = dsn
        self.session_id = session_id
        self.source_mode = source_mode
        self._connect_fn = connect_fn or (lambda d: psycopg.connect(d, autocommit=True))
        self._queue: queue.Queue[Optional[VehicleCrossingEvent]] = queue.Queue(
            maxsize=max_queue_size
        )
        self._stop_event = threading.Event()
        self._conn = None
        self._thread: Optional[threading.Thread] = None
        self.inserted_count = 0
        self.failed_count = 0

    @staticmethod
    def build_dsn(host: str, port: int, dbname: str, user: str, password: str) -> str:
        return f"host={host} port={port} dbname={dbname} user={user} password={password} connect_timeout=5"

    def start(self) -> None:
        """Start the background database writer thread."""
        if self._thread is not None and self._thread.is_alive():
            return
        self._stop_event.clear()
        self._thread = threading.Thread(
            target=self._worker_loop,
            name="pg-event-writer",
            daemon=True,
        )
        self._thread.start()
        logger.info("Started async PostgreSQL writer (session_id=%s)", self.session_id)

    def enqueue(self, event: VehicleCrossingEvent) -> bool:
        """Non-blocking enqueue of a vehicle crossing event."""
        try:
            self._queue.put_nowait(event)
            return True
        except queue.Full:
            self.failed_count += 1
            logger.error("Event queue full; dropping tracking_id=%s", event.tracking_id)
            return False

    def _ensure_connection(self) -> bool:
        if self._conn is not None:
            return True
        try:
            self._conn = self._connect_fn(self.dsn)
            return True
        except Exception as exc:
            logger.warning("PostgreSQL connection failed: %s", exc)
            self._conn = None
            return False

    def _close_connection(self) -> None:
        if self._conn is not None:
            try:
                self._conn.close()
            except Exception:
                pass
            self._conn = None

    def _write_event(self, event: VehicleCrossingEvent) -> bool:
        for attempt in range(2):
            if not self._ensure_connection():
                time.sleep(0.5)
                continue
            try:
                with self._conn.cursor() as cur:
                    cur.execute(
                        INSERT_EVENT_SQL,
                        (
                            self.session_id,
                            event.tracking_id,
                            event.vehicle_type,
                            event.vehicle_color,
                            event.direction,
                            round(float(event.confidence), 4),
                            self.source_mode,
                            event.first_seen_at,
                            event.last_seen_at,
                            event.snapshot_filename,
                            event.event_timestamp,
                        ),
                    )
                self.inserted_count += 1
                return True
            except Exception as exc:
                logger.warning("DB write attempt %d failed: %s", attempt + 1, exc)
                self._close_connection()
                time.sleep(0.25)
        self.failed_count += 1
        return False

    def _worker_loop(self) -> None:
        while not self._stop_event.is_set() or not self._queue.empty():
            try:
                item = self._queue.get(timeout=0.25)
            except queue.Empty:
                continue

            if item is None:
                self._queue.task_done()
                break

            self._write_event(item)
            self._queue.task_done()

        self._close_connection()

    def close(self, timeout: float = 5.0) -> None:
        """Flush queued events and stop the background writer thread."""
        self._stop_event.set()
        try:
            self._queue.put_nowait(None)
        except queue.Full:
            pass
        if self._thread is not None:
            self._thread.join(timeout=timeout)
        self._close_connection()
        logger.info(
            "Async PostgreSQL writer stopped (inserted=%d, failed=%d)",
            self.inserted_count,
            self.failed_count,
        )


def persist_session_record(dsn: str, session_data: dict, source_mode: str = "cpu-yolo") -> bool:
    """Persist or update an analysis_sessions summary row safely."""
    try:
        with psycopg.connect(dsn, autocommit=True) as conn:
            with conn.cursor() as cur:
                cur.execute(
                    UPSERT_SESSION_SQL,
                    (
                        session_data.get("sessionId"),
                        session_data.get("videoId"),
                        session_data.get("videoFilename"),
                        source_mode,
                        session_data.get("status", "Completed"),
                        float(session_data.get("durationSec") or 0.0),
                        int(session_data.get("totalFrames") or 0),
                        int(session_data.get("processedFrames") or 0),
                        int(session_data.get("uniqueTrackedIds") or 0),
                        int(session_data.get("crossedCount") or 0),
                        session_data.get("startedAt"),
                        session_data.get("endedAt"),
                        session_data.get("error"),
                    ),
                )
        return True
    except Exception as exc:
        logger.warning("Failed to persist analysis_sessions row: %s", exc)
        return False
