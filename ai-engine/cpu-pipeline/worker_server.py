"""Host-side HTTP AI Worker for interactive video analysis sessions (Phase 4+).

Runs natively on the Windows host CPU (keeping a single YOLOv8n model in memory)
and exposes session lifecycle control + live MJPEG annotated frames to the Express backend.
"""

from collections import deque
from dataclasses import dataclass, field
from datetime import datetime, timezone
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import logging
import os
from pathlib import Path
import threading
import time
from typing import Any, Deque, Dict, List, Optional
import uuid

import cv2
import numpy as np

from color_classifier import VehicleColorClassifier
from config import PROJECT_ROOT, load_config
from db_writer import AsyncDatabaseWriter, persist_session_record
from detector import VehicleDetector
from line_counter import VirtualLineCounter
from overlay import draw_analytics_frame, format_vehicle_label
from snapshot_manager import SnapshotManager
from tracker import SortTracker, TrackedVehicle

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("ai-worker")

ACTIVE_STATES = {"Initializing", "Processing", "Paused"}


@dataclass
class SessionState:
    session_id: str
    video_id: str
    video_filename: str
    video_path: Optional[Path]
    source_type: str = "upload"
    stream_source: str = ""
    loop_stream: bool = False
    status: str = "Initializing"
    error: Optional[str] = None
    total_frames: int = 0
    processed_frames: int = 0
    inferred_frames: int = 0
    source_fps: float = 12.5
    duration_sec: float = 0.0
    current_time_sec: float = 0.0
    processing_fps: float = 0.0
    currently_tracked: int = 0
    unique_tracked_ids: int = 0
    tracked_by_type: Dict[str, int] = field(default_factory=dict)
    crossed_count: int = 0
    incoming_count: int = 0
    outgoing_count: int = 0
    counts_by_type: Dict[str, int] = field(default_factory=dict)
    counts_by_color: Dict[str, int] = field(default_factory=dict)
    recent_events: Deque[dict] = field(default_factory=lambda: deque(maxlen=50))
    active_vehicles: List[dict] = field(default_factory=list)
    started_at: str = field(default_factory=lambda: datetime.now(timezone.utc).isoformat())
    ended_at: Optional[str] = None
    settings: Dict[str, Any] = field(default_factory=dict)

    pause_event: threading.Event = field(default_factory=threading.Event, repr=False)
    stop_event: threading.Event = field(default_factory=threading.Event, repr=False)
    frame_cond: threading.Condition = field(default_factory=threading.Condition, repr=False)
    latest_jpeg: Optional[bytes] = field(default=None, repr=False)
    thread: Optional[threading.Thread] = field(default=None, repr=False)

    def __post_init__(self) -> None:
        self.pause_event.set()  # Set means running; cleared means paused

    def to_dict(self) -> dict:
        progress = 0.0
        if self.total_frames > 0:
            progress = min(100.0, round((self.processed_frames / self.total_frames) * 100.0, 1))
        elif self.status == "Completed":
            progress = 100.0
        return {
            "sessionId": self.session_id,
            "videoId": self.video_id,
            "videoFilename": self.video_filename,
            "status": self.status,
            "error": self.error,
            "totalFrames": self.total_frames,
            "processedFrames": self.processed_frames,
            "inferredFrames": self.inferred_frames,
            "sourceFps": round(self.source_fps, 2),
            "durationSec": round(self.duration_sec, 2),
            "currentTimeSec": round(self.current_time_sec, 2),
            "processingFps": round(self.processing_fps, 2),
            "progressPct": progress,
            "currentlyTracked": self.currently_tracked,
            "uniqueTrackedIds": self.unique_tracked_ids,
            "trackedByType": self.tracked_by_type,
            "crossedCount": self.crossed_count,
            "incomingCount": self.incoming_count,
            "outgoingCount": self.outgoing_count,
            "countsByType": self.counts_by_type,
            "countsByColor": self.counts_by_color,
            "recentEvents": list(self.recent_events),
            "activeVehicles": self.active_vehicles,
            "startedAt": self.started_at,
            "endedAt": self.ended_at,
            "settings": self.settings,
        }


class AIWorkerManager:
    """Manages shared YOLO model and single active video analysis session."""

    def __init__(self) -> None:
        self.cfg = load_config()
        self.upload_dir = Path(os.getenv("UPLOAD_DIR", str(PROJECT_ROOT / "data" / "uploads")))
        self.upload_dir.mkdir(parents=True, exist_ok=True)
        self.snapshot_mgr = SnapshotManager()
        self._lock = threading.Lock()
        self._model_lock = threading.Lock()
        self._detector: Optional[VehicleDetector] = None
        self._sessions: Dict[str, SessionState] = {}
        self._active_session_id: Optional[str] = None

    def get_detector(self, confidence_threshold: Optional[float] = None) -> VehicleDetector:
        with self._model_lock:
            if self._detector is None:
                self._detector = VehicleDetector(
                    model_path=self.cfg.model_path,
                    vehicle_classes=self.cfg.vehicle_classes,
                    confidence_threshold=confidence_threshold or self.cfg.confidence_threshold,
                    iou_threshold=self.cfg.iou_threshold,
                    imgsz=self.cfg.imgsz,
                    cpu_threads=self.cfg.cpu_threads,
                    class_thresholds=self.cfg.class_thresholds,
                )
            if confidence_threshold is not None:
                self._detector.confidence_threshold = max(0.15, min(0.95, float(confidence_threshold)))
            return self._detector

    def _resolve_video_path(self, stored_filename: str) -> Path:
        safe_name = Path(stored_filename).name
        candidate = (self.upload_dir / safe_name).resolve()
        if not str(candidate).startswith(str(self.upload_dir.resolve())):
            raise ValueError("Invalid video filename.")
        if not candidate.exists():
            raise FileNotFoundError(f"Uploaded video file not found: {safe_name}")
        return candidate

    def get_health(self) -> dict:
        with self._lock:
            active = self._sessions.get(self._active_session_id) if self._active_session_id else None
            active_id = active.session_id if active and active.status in ACTIVE_STATES else None
            return {
                "status": "ok",
                "modelLoaded": self._detector is not None,
                "activeSessionId": active_id,
            }

    def get_active_session(self) -> Optional[SessionState]:
        with self._lock:
            if self._active_session_id:
                return self._sessions.get(self._active_session_id)
            return None

    def get_session(self, session_id: str) -> Optional[SessionState]:
        with self._lock:
            return self._sessions.get(session_id)

    def _resolve_source(
        self,
        source_type: str,
        stored_filename: str,
        original_name: str,
    ) -> tuple[str, Optional[Path], str, bool]:
        if source_type == "sample":
            sample_path = (PROJECT_ROOT / "sample-media" / "car-detection.mp4").resolve()
            if not sample_path.exists():
                raise FileNotFoundError("Sample video sample-media/car-detection.mp4 not found.")
            return str(sample_path), sample_path, "Sample Traffic Feed (car-detection.mp4)", True
        if source_type == "rtsp":
            return self.cfg.rtsp_url, None, f"Live RTSP ({self.cfg.rtsp_url})", False

        video_path = self._resolve_video_path(stored_filename)
        return str(video_path), video_path, original_name or stored_filename, False

    def start_session(
        self,
        video_id: str,
        stored_filename: str,
        original_name: str,
        settings: Optional[dict] = None,
        source_type: str = "upload",
    ) -> SessionState:
        stream_source, video_path, display_name, loop_stream = self._resolve_source(
            source_type, stored_filename, original_name
        )
        settings = settings or {}

        with self._lock:
            if self._active_session_id:
                existing = self._sessions.get(self._active_session_id)
                if existing and existing.status in ACTIVE_STATES:
                    raise RuntimeError(
                        f"Another analysis session ({existing.session_id}) is currently {existing.status}."
                    )

            session_id = f"vid-{uuid.uuid4().hex[:12]}"
            state = SessionState(
                session_id=session_id,
                video_id=video_id or source_type,
                video_filename=display_name,
                video_path=video_path,
                source_type=source_type,
                stream_source=stream_source,
                loop_stream=loop_stream,
                status="Initializing",
                settings={
                    "confidenceThreshold": float(
                        settings.get("confidenceThreshold", self.cfg.confidence_threshold)
                    ),
                    "frameSkip": max(1, int(settings.get("frameSkip", self.cfg.frame_skip))),
                    "inputWidth": int(settings.get("inputWidth", self.cfg.input_width)),
                    "inputHeight": int(settings.get("inputHeight", self.cfg.input_height)),
                    "lineYRatio": float(settings.get("lineYRatio", self.cfg.line_p1[1])),
                },
            )
            self._sessions[session_id] = state
            self._active_session_id = session_id

            worker = threading.Thread(
                target=self._run_session,
                args=(state,),
                name=f"ai-session-{session_id}",
                daemon=True,
            )
            state.thread = worker
            worker.start()
            return state

    def pause_session(self, session_id: str) -> SessionState:
        state = self._require_session(session_id)
        if state.status != "Processing":
            raise ValueError(f"Cannot pause session in state '{state.status}'.")
        state.pause_event.clear()
        state.status = "Paused"
        logger.info("Paused session %s", session_id)
        return state

    def resume_session(self, session_id: str) -> SessionState:
        state = self._require_session(session_id)
        if state.status != "Paused":
            raise ValueError(f"Cannot resume session in state '{state.status}'.")
        state.status = "Processing"
        state.pause_event.set()
        logger.info("Resumed session %s", session_id)
        return state

    def stop_session(self, session_id: str) -> SessionState:
        state = self._require_session(session_id)
        if state.status in ACTIVE_STATES:
            state.stop_event.set()
            state.pause_event.set()  # Unblock if paused
            if state.thread and state.thread.is_alive():
                state.thread.join(timeout=5.0)
            if state.status in ACTIVE_STATES:
                state.status = "Stopped"
                state.ended_at = datetime.now(timezone.utc).isoformat()
        with state.frame_cond:
            state.frame_cond.notify_all()
        logger.info("Stopped session %s", session_id)
        return state

    def _require_session(self, session_id: str) -> SessionState:
        state = self.get_session(session_id)
        if not state:
            raise KeyError(f"Session not found: {session_id}")
        return state

    def _run_session(self, state: SessionState) -> None:
        cap = None
        db_writer = None
        dsn = None
        try:
            detector = self.get_detector(state.settings["confidenceThreshold"])
            tracker = SortTracker(
                max_age=self.cfg.track_max_age,
                min_hits=self.cfg.track_min_hits,
                iou_threshold=self.cfg.track_iou_threshold,
                max_history=self.cfg.track_max_history,
            )
            color_clf = VehicleColorClassifier()
            width = state.settings["inputWidth"]
            height = state.settings["inputHeight"]
            y_ratio = max(0.05, min(0.95, state.settings["lineYRatio"]))
            counter = VirtualLineCounter(
                line_p1_norm=(0.0, y_ratio),
                line_p2_norm=(1.0, y_ratio),
                frame_width=width,
                frame_height=height,
                incoming_side=self.cfg.incoming_side,
            )

            source_target = state.stream_source or str(state.video_path)
            if state.source_type == "rtsp":
                os.environ["OPENCV_FFMPEG_CAPTURE_OPTIONS"] = f"rtsp_transport;{self.cfg.rtsp_transport}"
                cap = cv2.VideoCapture(source_target, cv2.CAP_FFMPEG)
            else:
                cap = cv2.VideoCapture(source_target)
            if not cap.isOpened():
                raise RuntimeError(f"OpenCV could not open source: {state.video_filename}")

            src_fps = cap.get(cv2.CAP_PROP_FPS)
            if not src_fps or src_fps <= 1.0 or src_fps > 120.0:
                src_fps = 15.0
            total_frames = 0 if state.loop_stream or state.source_type == "rtsp" else int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
            state.source_fps = float(src_fps)
            state.total_frames = max(0, total_frames)
            state.duration_sec = (total_frames / src_fps) if total_frames > 0 else 0.0

            dsn = AsyncDatabaseWriter.build_dsn(
                host=self.cfg.pg_host,
                port=self.cfg.pg_port,
                dbname=self.cfg.pg_db,
                user=self.cfg.pg_user,
                password=self.cfg.pg_password,
            )
            db_writer = AsyncDatabaseWriter(
                dsn=dsn, session_id=state.session_id, source_mode="cpu-yolo"
            )
            db_writer.start()

            state.status = "Processing"
            persist_session_record(dsn, state.to_dict(), source_mode="cpu-yolo")
            frame_skip = state.settings["frameSkip"]
            tracks: List[TrackedVehicle] = []
            track_colors: Dict[int, str] = {}
            seen_track_types: Dict[int, str] = {}
            track_snapshots: Dict[int, str] = {}
            flash_frames = 0
            frame_idx = 0
            t_start = time.perf_counter()
            paused_accum = 0.0
            frame_interval = 1.0 / min(src_fps, 20.0)

            while not state.stop_event.is_set():
                if not state.pause_event.is_set():
                    pause_t0 = time.perf_counter()
                    while not state.pause_event.is_set() and not state.stop_event.is_set():
                        time.sleep(0.08)
                    paused_accum += time.perf_counter() - pause_t0
                    continue

                loop_t0 = time.perf_counter()
                ok, frame = cap.read()
                if not ok or frame is None:
                    if state.loop_stream and not state.stop_event.is_set():
                        cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                        tracker._tracks.clear()
                        counter._last_centroid.clear()
                        continue
                    break

                frame_idx += 1
                resized = cv2.resize(frame, (width, height))

                if (frame_idx - 1) % frame_skip == 0:
                    detections = detector.detect(resized)
                    tracks = tracker.update(detections)
                    state.inferred_frames += 1
                    for trk in tracks:
                        seen_track_types[trk.track_id] = trk.vehicle_type
                        if trk.time_since_update == 0:
                            track_colors[trk.track_id] = color_clf.classify_track(
                                resized, trk.track_id, trk.bbox
                            )
                    new_events = counter.update(tracks, track_colors)
                    if new_events:
                        flash_frames = 6
                        track_map = {t.track_id: t for t in tracks}
                        for ev in new_events:
                            trk = track_map.get(ev.tracking_id)
                            if trk is not None:
                                lbl = format_vehicle_label(
                                    ev.vehicle_type, ev.tracking_id, ev.vehicle_color, ev.confidence
                                )
                                ev.snapshot_filename = self.snapshot_mgr.save_vehicle_snapshot(
                                    resized, trk.bbox, state.session_id, ev.tracking_id, lbl
                                )
                                if ev.snapshot_filename:
                                    track_snapshots[ev.tracking_id] = ev.snapshot_filename
                            db_writer.enqueue(ev)
                            ev_dict = ev.to_dict()
                            if ev.snapshot_filename:
                                ev_dict["snapshotUrl"] = f"/api/snapshots/{ev.snapshot_filename}"
                            state.recent_events.appendleft(ev_dict)
                            state.counts_by_type[ev.vehicle_type] = (
                                state.counts_by_type.get(ev.vehicle_type, 0) + 1
                            )
                            state.counts_by_color[ev.vehicle_color] = (
                                state.counts_by_color.get(ev.vehicle_color, 0) + 1
                            )

                if flash_frames > 0:
                    flash_frames -= 1

                active_elapsed = max(time.perf_counter() - t_start - paused_accum, 1e-6)
                proc_fps = frame_idx / active_elapsed
                annotated = draw_analytics_frame(
                    resized, tracks, track_colors, counter, proc_fps, flash_frames
                )

                ok_jpg, buf = cv2.imencode(
                    ".jpg", annotated, [int(cv2.IMWRITE_JPEG_QUALITY), 78]
                )
                if ok_jpg:
                    with state.frame_cond:
                        state.latest_jpeg = buf.tobytes()
                        state.frame_cond.notify_all()

                tracked_summary: Dict[str, int] = {}
                for vtype in seen_track_types.values():
                    tracked_summary[vtype] = tracked_summary.get(vtype, 0) + 1

                state.processed_frames = frame_idx
                state.current_time_sec = frame_idx / src_fps
                state.processing_fps = proc_fps
                state.currently_tracked = len(tracks)
                state.unique_tracked_ids = tracker.total_unique_ids
                state.tracked_by_type = tracked_summary
                state.crossed_count = counter.total_count
                state.incoming_count = counter.incoming_count
                state.outgoing_count = counter.outgoing_count
                state.active_vehicles = [
                    {
                        "trackingId": t.track_id,
                        "vehicleType": t.vehicle_type,
                        "vehicleColor": track_colors.get(t.track_id, "Other"),
                        "confidence": round(float(t.confidence), 3),
                        "firstSeenAt": t.first_seen_at.isoformat(),
                        "lastSeenAt": t.last_seen_at.isoformat(),
                        "trackingStatus": "Crossed" if counter.has_crossed(t.track_id) else (
                            "Occluded" if t.time_since_update > 0 else "Tracked"
                        ),
                        "snapshotFilename": track_snapshots.get(t.track_id),
                        "snapshotUrl": (
                            f"/api/snapshots/{track_snapshots[t.track_id]}"
                            if t.track_id in track_snapshots
                            else None
                        ),
                    }
                    for t in tracks
                ]

                # Pace fast non-inferred frames so the user sees video playback smoothly
                elapsed_step = time.perf_counter() - loop_t0
                if elapsed_step < frame_interval:
                    time.sleep(frame_interval - elapsed_step)

            if state.stop_event.is_set():
                state.status = "Stopped"
            else:
                state.status = "Completed"
            state.currently_tracked = 0
            state.active_vehicles = []
            state.ended_at = datetime.now(timezone.utc).isoformat()
            logger.info(
                "Session %s finished with status=%s (frames=%d, crossed=%d)",
                state.session_id,
                state.status,
                state.processed_frames,
                state.crossed_count,
            )
        except Exception as exc:
            logger.exception("Session %s failed", state.session_id)
            state.status = "Failed"
            state.error = str(exc)
            state.ended_at = datetime.now(timezone.utc).isoformat()
        finally:
            if cap is not None:
                cap.release()
            if db_writer is not None:
                db_writer.close(timeout=5.0)
            if dsn is not None:
                persist_session_record(dsn, state.to_dict(), source_mode="cpu-yolo")
            with state.frame_cond:
                state.frame_cond.notify_all()


WORKER = AIWorkerManager()


class WorkerHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, format: str, *args: Any) -> None:
        return  # Keep stdout focused on session logs

    def _send_json(self, code: int, payload: dict) -> None:
        raw = json.dumps(payload).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(raw)))
        self.end_headers()
        self.wfile.write(raw)

    def _read_json(self) -> dict:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length <= 0:
            return {}
        body = self.rfile.read(length)
        return json.loads(body.decode("utf-8"))

    def do_GET(self) -> None:
        path = self.path.split("?", 1)[0]

        if path == "/health":
            self._send_json(HTTPStatus.OK, WORKER.get_health())
            return

        if path == "/sessions/active":
            active = WORKER.get_active_session()
            self._send_json(
                HTTPStatus.OK,
                {"session": active.to_dict() if active else None},
            )
            return

        parts = [p for p in path.split("/") if p]
        if len(parts) == 3 and parts[0] == "sessions":
            session_id, action = parts[1], parts[2]
            state = WORKER.get_session(session_id)
            if not state:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": "Session not found"})
                return

            if action == "status":
                self._send_json(HTTPStatus.OK, state.to_dict())
                return

            if action == "frame.jpg":
                with state.frame_cond:
                    jpg = state.latest_jpeg
                if not jpg:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "No frame available yet"})
                    return
                self.send_response(HTTPStatus.OK)
                self.send_header("Content-Type", "image/jpeg")
                self.send_header("Content-Length", str(len(jpg)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(jpg)
                return

            if action == "stream.mjpg":
                self._serve_mjpeg(state)
                return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})

    def do_POST(self) -> None:
        path = self.path.split("?", 1)[0]

        if path == "/sessions/start":
            try:
                body = self._read_json()
                state = WORKER.start_session(
                    video_id=str(body.get("videoId", "")),
                    stored_filename=str(body.get("storedFilename", "")),
                    original_name=str(body.get("originalName", "")),
                    settings=body.get("settings"),
                    source_type=str(body.get("sourceType", "upload")),
                )
                self._send_json(HTTPStatus.CREATED, {"session": state.to_dict()})
            except RuntimeError as exc:
                self._send_json(HTTPStatus.CONFLICT, {"error": str(exc)})
            except (ValueError, FileNotFoundError) as exc:
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": str(exc)})
            except Exception as exc:
                self._send_json(HTTPStatus.INTERNAL_SERVER_ERROR, {"error": str(exc)})
            return

        parts = [p for p in path.split("/") if p]
        if len(parts) == 3 and parts[0] == "sessions":
            session_id, action = parts[1], parts[2]
            try:
                if action == "pause":
                    state = WORKER.pause_session(session_id)
                elif action == "resume":
                    state = WORKER.resume_session(session_id)
                elif action == "stop":
                    state = WORKER.stop_session(session_id)
                else:
                    self._send_json(HTTPStatus.NOT_FOUND, {"error": "Unknown action"})
                    return
                self._send_json(HTTPStatus.OK, {"session": state.to_dict()})
            except KeyError as exc:
                self._send_json(HTTPStatus.NOT_FOUND, {"error": str(exc)})
            except ValueError as exc:
                self._send_json(HTTPStatus.CONFLICT, {"error": str(exc)})
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Not found"})

    def _serve_mjpeg(self, state: SessionState) -> None:
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", "multipart/x-mixed-replace; boundary=frame")
        self.send_header("Cache-Control", "no-store")
        self.end_headers()

        last_sent: Optional[bytes] = None
        try:
            while True:
                with state.frame_cond:
                    if state.latest_jpeg is last_sent and state.status in ACTIVE_STATES:
                        state.frame_cond.wait(timeout=0.5)
                    jpg = state.latest_jpeg

                if jpg and jpg is not last_sent:
                    last_sent = jpg
                    header = (
                        b"--frame\r\n"
                        b"Content-Type: image/jpeg\r\n"
                        + f"Content-Length: {len(jpg)}\r\n\r\n".encode("ascii")
                    )
                    self.wfile.write(header)
                    self.wfile.write(jpg)
                    self.wfile.write(b"\r\n")
                    self.wfile.flush()

                if state.status not in ACTIVE_STATES and jpg is last_sent:
                    break
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass


def main() -> None:
    host = os.getenv("AI_WORKER_HOST", "0.0.0.0")
    port = int(os.getenv("AI_WORKER_PORT", "8001"))
    server = ThreadingHTTPServer((host, port), WorkerHandler)
    logger.info("AI Worker listening on http://%s:%d (upload_dir=%s)", host, port, WORKER.upload_dir)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        logger.info("Shutting down AI Worker...")
    finally:
        active = WORKER.get_active_session()
        if active and active.status in ACTIVE_STATES:
            WORKER.stop_session(active.session_id)
        server.server_close()


if __name__ == "__main__":
    main()
