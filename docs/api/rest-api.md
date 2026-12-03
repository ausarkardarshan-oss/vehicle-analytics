# REST API Documentation

**Base URL:** `http://localhost:5000/api`  
**CORS Origin:** Configured via `CORS_ORIGIN` in `.env` (default `http://localhost:5173`, methods `GET`, `POST`, `DELETE`).

---

## 1. Analytics & History Endpoints

### Common Query Filters
Supported on `/analytics/*`, `/events`, and `/events/export`:

| Parameter | Type | Validation / Allowed Values |
| :--- | :--- | :--- |
| `startDate` | ISO-8601 string | Valid date/time; must be `<= endDate` |
| `endDate` | ISO-8601 string | Valid date/time; must be `>= startDate` |
| `vehicleType` | string | `Car`, `Motorcycle`, `Bicycle`, `Bus`, `Truck`, `Other` |
| `vehicleColor` | string | `White`, `Black`, `Silver`, `Gray`, `Red`, `Blue`, `Green`, `Yellow`, `Brown`, `Other` |
| `direction` | string | `Incoming`, `Outgoing` |
| `trackingId` | integer | Non-negative integer |
| `sortOrder` | string | `desc` (default) or `asc` |

Invalid parameters return **`400 Bad Request`** with `{ "error": "..." }`.

- `GET /api/health` — Checks Express API and PostgreSQL (`200 ok` or `503 degraded`).
- `GET /api/analytics/summary` — Combined `totalVehicles`, `byType`, `byColor`, `directions`.
- `GET /api/analytics/total` — `{ "total": <number> }`.
- `GET /api/analytics/by-type` — `{ "items": [{ "type", "count" }] }`.
- `GET /api/analytics/by-color` — `{ "items": [{ "color", "count" }] }`.
- `GET /api/analytics/directions` — `{ "incoming", "outgoing", "breakdown" }`.
- `GET /api/analytics/daily` — UTC daily totals & incoming/outgoing counts.
- `GET /api/analytics/hourly` — UTC hourly totals & incoming/outgoing counts.
- `GET /api/events` — Paginated events (`page`, `limit` 1..100) including `first_seen_at`, `last_seen_at`, `snapshot_filename`.
- `GET /api/events/export` — Streams filtered events as RFC-4180 CSV (`text/csv`).
- `GET /api/sessions` — Paginated analysis session summaries (`analysis_sessions` joined with `vehicle_events`).
- `GET /api/stream/status` — Live MediaMTX RTSP/HLS status (`traffic` and `traffic_annotated`).

---

## 2. Video Upload & Cleanup Endpoints

- `POST /api/videos/upload` (`multipart/form-data`, field `video`)
  - Validates `.mp4`, `.avi`, `.mov` extensions, video MIME types, and `MAX_UPLOAD_MB` (default `150 MB`).
  - Stores with a UUID filename (never exposes server filesystem paths in responses).
  - Automatically prunes expired temporary uploads (`cleanupExpiredUploads`).
- `GET /api/videos` — Lists available uploaded videos.
- `GET /api/videos/:videoId/file` — Streams video with HTTP `206 Partial Content` byte-range support.
- `DELETE /api/videos/:videoId` — Deletes temporary uploaded video from disk.

---

## 3. AI Analysis Session Control & Snapshot Endpoints

Proxied to the host-side Python AI Worker (`AI_WORKER_URL`, default `http://localhost:8001` or `http://host.docker.internal:8001` in Docker):

- `GET /api/analysis/worker-health` — Checks Python AI Worker reachability and model load state.
- `GET /api/analysis/active` — Returns active/most-recent session state if any.
- `POST /api/analysis/start` (`{ videoId, settings?: { confidenceThreshold, frameSkip, inputWidth, inputHeight, lineYRatio } }`) — Starts processing (`201 Created`, or `409 Conflict` if another session is active).
- `POST /api/analysis/:sessionId/pause` — Pauses frame processing safely.
- `POST /api/analysis/:sessionId/resume` — Resumes paused processing.
- `POST /api/analysis/:sessionId/stop` — Stops processing and releases OpenCV/DB handles.
- `GET /api/analysis/:sessionId/status` — Live progress, FPS, timeline, `currentlyTracked`, `uniqueTrackedIds`, `crossedCount`, `activeVehicles`, `recentEvents`.
- `GET /api/analysis/:sessionId/stream` — Live annotated MJPEG stream (`multipart/x-mixed-replace`).
- `GET /api/analysis/:sessionId/frame` — Latest annotated JPEG frame.
- `GET /api/snapshots/:filename` — Serves captured per-event vehicle snapshot JPEGs safely (regex + path-containment validated).
