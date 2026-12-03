# Real-Time Vehicle Analytics Pipeline

An end-to-end, real-time AI vehicle analytics system built for live RTSP traffic video ingestion, vehicle detection, multi-object tracking, color estimation, directional virtual line-crossing counting, PostgreSQL persistence, REST API delivery, and React dashboard visualization.

> **Hardware & Runtime Transparency:** Local development runs on a CPU-only **OpenCV + YOLOv8n + pure-NumPy SORT** pipeline tailored for a Windows laptop without an NVIDIA GPU (Intel Core i3-6006U @ 2.00 GHz, 8 GB RAM, Intel HD Graphics 520). A separate **NVIDIA DeepStream 7.1** integration module is prepared under [`ai-engine/deepstream/`](ai-engine/deepstream/README.md) for compatible Linux NVIDIA GPU / cloud GPU environments and is **pending GPU hardware for live execution**.

---

## 1. Project Status

- [x] **Phase 0**: Environment Verification & Project Setup
- [x] **Phase 1**: MediaMTX Video Streaming Setup
- [x] **Phase 2**: Vehicle Detection (YOLOv8n + OpenCV on CPU)
- [x] **Phase 3**: Vehicle Tracking & Unique IDs (Pure-NumPy SORT)
- [x] **Phase 4**: Vehicle Color Classification (HSV + Inner-ROI + Temporal Voting)
- [x] **Phase 5**: Virtual Line Crossing & Directional Counting
- [x] **Phase 6**: PostgreSQL Database Integration (Schema, Indexes, Async Queue Writer)
- [x] **Phase 7**: Node.js & Express REST Backend
- [x] **Phase 8**: React + Vite Analytics Dashboard
- [x] **Phase 9**: Complete Integration & Testing
- [x] **Phase 10**: NVIDIA DeepStream Integration Preparation *(configs & blueprint ready; GPU execution pending hardware)*
- [x] **Phase 11**: Dockerization & Final Deployment (`mediamtx`, `postgres`, `backend`, `frontend`)
- [x] **Phase 12**: Documentation & Final Submission

---

## 2. Problem Statement & Objectives

### Problem Statement
Traffic cameras and roadside video feeds produce continuous unstructured video streams. Manual counting and categorization are error-prone and non-scalable, while GPU-accelerated enterprise pipelines (such as NVIDIA DeepStream) require dedicated CUDA hardware that is not always available during local development.

### Objectives
1. Ingest live RTSP video streams reliably via MediaMTX and FFmpeg.
2. Detect and classify vehicles (`Car`, `Motorcycle`, `Bus`, `Truck`, `Other`) in real time on CPU.
3. Maintain consistent unique tracking IDs across consecutive frames and temporary detection dropouts.
4. Estimate vehicle color (`White`, `Black`, `Silver`, `Gray`, `Red`, `Blue`, `Green`, `Yellow`, `Other`).
5. Detect directional crossings (`Incoming` / `Outgoing`) across a configurable virtual line without duplicate counting.
6. Persist structured crossing events asynchronously to PostgreSQL with database-level deduplication.
7. Expose validated analytics and live stream status through a Node.js + Express REST API.
8. Visualize live metrics, charts, recent event logs, and HLS video preview in a responsive React dashboard.
9. Provide a clean migration path to NVIDIA DeepStream SDK without breaking local CPU execution.

---

## 3. Requirements

### Functional Requirements
- Continuous RTSP video ingestion with automatic reconnection on stream drops.
- Automated bounding-box vehicle detection, classification, tracking ID assignment, and color estimation.
- Configurable virtual counting line with single-count enforcement per vehicle crossing.
- Asynchronous event persistence to PostgreSQL (`vehicle_events` table).
- REST endpoints for totals, type/color/direction distributions, daily trends, paginated/filtered events, stream status, and health check.
- Live dashboard with KPI cards, charts, date/category filters, event table, and HLS video preview.

### Non-Functional Requirements
- **Resource Efficiency:** Tuned for an 8 GB RAM / dual-core CPU host (`640x360` processing resolution, `imgsz=416`, `frame_skip=2`, `cpu_threads=2`, and `<= 896 MB` total Docker memory limits across containers).
- **Non-Blocking I/O:** Background `queue.Queue` thread for PostgreSQL writes so inference never stalls on database latency.
- **Data Integrity:** Parameterized SQL queries, `CHECK` constraints, and `UNIQUE (session_id, tracking_id, direction)` with `ON CONFLICT DO NOTHING`.
- **Security Hygiene:** Secrets loaded from `.env` (excluded from Git via `.gitignore`), `helmet` security headers, and strict query validation.

---

## 4. System Architecture & Technology Stack

Detailed diagrams are available in:
- [System Architecture & Pipeline Flow](docs/architecture/system-architecture.md)
- [Database Schema & ER Diagram](docs/architecture/database-schema.md)
- [REST API Documentation](docs/api/rest-api.md)

| Layer | Local CPU Stack (Active) | Target GPU Stack (Prepared) |
| :--- | :--- | :--- |
| **Streaming** | MediaMTX (`bluenviron/mediamtx:latest`), FFmpeg, RTSP (`:8554`), Low-Latency HLS (`:8888`) | Same MediaMTX RTSP/HLS server |
| **Computer Vision** | Python 3.14, OpenCV `4.14`, Ultralytics `YOLOv8n` (`torch 2.15.0+cpu`), pure-NumPy `SORT`, HSV ROI Color, `VirtualLineCounter` | NVIDIA DeepStream `7.1`, GStreamer, `nvinfer` PGIE/SGIE, `NvDCF`, `nvdsanalytics`, `pyds` |
| **Database** | PostgreSQL `16-alpine` (`pgdata` persistent Docker volume), `psycopg[binary] 3.3.9` | Same `vehicle_events` table (`source_mode='deepstream'`) |
| **Backend** | Node.js `v24`, Express `4`, `pg`, `cors`, `helmet`, `dotenv` | Same Express REST API |
| **Frontend** | React `18`, Vite `6`, Recharts `2`, Lucide Icons, `hls.js`, Nginx `1.27-alpine` | Same React Dashboard |
| **DevOps** | Docker & Docker Compose, `.env.example`, PowerShell helper scripts | NVIDIA NGC DeepStream container on Linux GPU host |

---

## 5. Folder Structure

```text
vehicle-analytics/
├── ai-engine/
│   ├── configs/
│   │   └── pipeline_config.yaml      # CPU resolution, frame_skip, tracking & line-crossing config
│   ├── cpu-pipeline/
│   │   ├── config.py                 # .env + YAML config loader
│   │   ├── stream_reader.py          # Resilient TCP RTSP/MP4 reader with backoff reconnect
│   │   ├── detector.py               # CPU YOLOv8n vehicle detector
│   │   ├── tracker.py                # Pure-NumPy SORT (Kalman + Hungarian IoU)
│   │   ├── color_classifier.py       # Inner-ROI HSV color classifier + majority voting
│   │   ├── line_counter.py           # Segment-intersection directional line counter
│   │   ├── db_writer.py              # Async queue-backed PostgreSQL writer
│   │   ├── rtsp_publisher.py         # Optional FFmpeg pipe for annotated RTSP output
│   │   ├── detect_stream.py          # Phase 2 standalone runner
│   │   ├── track_stream.py           # Phase 3 standalone runner
│   │   ├── color_stream.py           # Phase 4 standalone runner
│   │   ├── count_stream.py           # Phase 5 standalone runner
│   │   └── run_pipeline.py           # Full CPU AI Engine (Phases 2-6 + annotated RTSP)
│   ├── deepstream/
│   │   ├── configs/                  # PGIE, SGIE, NvDCF, nvdsanalytics & label templates
│   │   ├── deepstream_pipeline.py    # GStreamer + pyds blueprint (Linux NVIDIA GPU)
│   │   └── README.md                 # DeepStream 7.1 compatibility & cloud GPU guide
│   ├── models/                       # yolov8n.pt (gitignored)
│   ├── tests/                        # 12 Python unit tests (tracker, color, line, DB, recovery)
│   └── requirements.txt
├── video-server/
│   └── mediamtx.yml                  # MediaMTX RTSP/HLS/API configuration
├── backend/
│   ├── src/                          # Express app, routes, controllers, services, middleware
│   ├── tests/                        # Node built-in API tests
│   ├── Dockerfile
│   └── package.json
├── frontend/
│   ├── src/                          # React components, pages, hooks, API client, CSS
│   ├── Dockerfile
│   ├── nginx.conf
│   └── package.json
├── database/
│   ├── init.sql                      # PostgreSQL schema, constraints & indexes
│   └── migrations/
│       └── 001_create_vehicle_events.sql
├── docs/
│   ├── api/rest-api.md
│   ├── architecture/
│   │   ├── system-architecture.md
│   │   └── database-schema.md
│   ├── screenshots/                  # Verified runtime CV pipeline snapshots
│   ├── color-classification.md
│   ├── deployment.md
│   ├── streaming.md
│   ├── testing-and-checklist.md
│   └── demo-script.md
├── scripts/
│   └── stream-sample.ps1             # FFmpeg sample MP4 -> MediaMTX RTSP streamer
├── docker-compose.yml                # mediamtx, postgres, backend, frontend
├── .env.example
├── .gitignore
└── README.md
```

---

## 6. Installation & Configuration

### Prerequisites
- Windows 10/11 (64-bit) with **Docker Desktop** (WSL2 engine running)
- **Python 3.13 / 3.14**
- **Node.js 20+** and **npm** (used `v24.19.0` / `npm 11.17.0`)
- **FFmpeg** (`winget install --id Gyan.FFmpeg -e --source winget`)

### Environment Setup
```powershell
cd "c:\Users\darshan Ausarkar\Desktop\vehicle-analytics"
Copy-Item .env.example .env
```
Edit `.env` to set your local `POSTGRES_PASSWORD` (keep `.env` out of Git).

### Python AI Engine Dependencies (CPU-only PyTorch)
Install CPU-only PyTorch wheels first so `pip` does not download multi-GB CUDA libraries:
```powershell
pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
pip install -r .\ai-engine\requirements.txt
```

---

## 7. How to Run the Project

### Option A: Recommended Containerized Stack + Host AI Engine
1. Start **MediaMTX**, **PostgreSQL**, **Express Backend**, and **React Frontend** in Docker:
   ```powershell
   docker compose up -d --build
   docker compose ps
   ```
2. **Terminal 1 (for UI Video Upload & Analysis)** — Start the host-side Python AI Worker (`port 8001`):
   ```powershell
   .\scripts\start-ai-worker.ps1
   ```
3. **Optional (for Live RTSP/HLS Camera Stream)** — Stream a sample traffic MP4 into MediaMTX:
   ```powershell
   .\scripts\stream-sample.ps1 -VideoPath ".\sample-media\car-detection.mp4"
   ```
4. Open the dark analytics dashboard at **[http://localhost:5173](http://localhost:5173)**, go to **Video Analysis**, upload an MP4/AVI/MOV file, adjust the virtual counting line if needed, and click **Run Analysis**.
5. Run the automated end-to-end verification suite anytime:
   ```powershell
   .\scripts\verify-e2e.ps1
   ```
6. Shut down cleanly:
   ```powershell
   docker compose down
   ```

*(See [docs/deployment.md](docs/deployment.md) and [docs/demo-script.md](docs/demo-script.md) for local dev-mode commands and the full demonstration walkthrough.)*

---

## 8. Verified Runtime Snapshots & Testing

All module test commands and verified results are documented in [docs/testing-and-checklist.md](docs/testing-and-checklist.md):
- **Python AI Unit Tests:** `python -m unittest discover -s ai-engine\tests -v` → **15/15 passed** (`0.285s`)
- **Backend API Tests:** `cd backend && npm test` → **6/6 passed** across 3 suites
- **Frontend Production Build:** `cd frontend && npm run build` → **built cleanly** (`manualChunks`)
- **Full End-to-End Integration (`.\scripts\verify-e2e.ps1`):** Uploaded `car-detection.mp4` (`10,187,200` bytes), verified invalid upload rejection (`HTTP 400`), Pause/Resume/Stop, and replayed all `1,192` frames to `Completed` (`uniqueTracked=59`, `crossed=37`: `33` Cars, `3` Buses, `1` Truck, AI Worker RAM `391.5 MB`), plus PostgreSQL `analysis_sessions` & `vehicle_events`, snapshot `HTTP 200`, and CSV export `HTTP 200`.

### Verified CV Pipeline Output Snapshots
| Phase 2: YOLOv8n Detection | Phase 3: SORT Tracking |
| :---: | :---: |
| ![Phase 2 Detection](docs/screenshots/phase2_detection.jpg) | ![Phase 3 Tracking](docs/screenshots/phase3_tracking.jpg) |
| **Phase 4: Color Estimation** | **Phase 6: Styled Labels & Multi-Class** |
| ![Phase 4 Color](docs/screenshots/phase4_color.jpg) | ![Phase 6 Styled Labels](docs/screenshots/phase6_styled_labels.jpg) |

---

## 9. Known Limitations, DeepStream Status & Future Enhancements

### Known Limitations
1. **CPU Throughput:** On an Intel Core i3-6006U CPU, YOLOv8n runs at ~2–12 FPS depending on resolution, `frame_skip`, and scene density; `frame_skip=2` and `imgsz=480` are used to keep CPU usage practical.
2. **Color Estimation:** OpenCV HSV color classification is an **estimate** affected by shadows, glare, camera white balance, and low-bitrate compression (documented in [docs/color-classification.md](docs/color-classification.md)).
3. **Single-Camera Line Geometry:** Default configuration defines one virtual crossing line (`COUNT_LINE_Y_RATIO=0.60`); multi-lane/multi-camera deployments require per-camera configs.

### NVIDIA DeepStream Integration Status
- **Status:** Architecture, configuration templates (`nvinfer` PGIE/SGIE, `NvDCF`, `nvdsanalytics`), compatibility matrix, and Python pad-probe pipeline ([deepstream_pipeline.py](ai-engine/deepstream/deepstream_pipeline.py)) are **prepared**.
- **Execution:** **Pending compatible NVIDIA GPU hardware** (requires Linux `Ubuntu 22.04`, `CUDA 12.6`, `TensorRT 10.4`, and compatible NVIDIA GPU/driver).

### Future Enhancements
- Run and benchmark [ai-engine/deepstream/deepstream_pipeline.py](ai-engine/deepstream/deepstream_pipeline.py) on a cloud GPU (`g4dn.xlarge` / L4) or Jetson Orin.
- Add WebSocket / Server-Sent Events (SSE) push updates to replace 5-second dashboard polling.
- Support multi-camera stream management (`camera_id` column and per-camera virtual zones/lines).
- Add CSV/JSON analytics export from the dashboard.
