# Dockerization & Deployment Guide (Phase 11)

## Resource-Aware Architecture

Because the local development machine has **8 GB RAM** and ~3.78 GB allocated to Docker Desktop, the stack is split intentionally:

- **Inside Docker (`docker-compose.yml`, <= 896 MB total memory limits):**
  1. `mediamtx` (`bluenviron/mediamtx:latest`, `256m` limit) — RTSP `:8554`, HLS `:8888`, API `127.0.0.1:9997`
  2. `postgres` (`postgres:16-alpine`, `256m` limit) — Persistent `pgdata` volume + `database/init.sql`
  3. `backend` (`node:22-alpine`, `256m` limit) — Express REST API `:5000`, waits for healthy `postgres`
  4. `frontend` (`nginx:1.27-alpine`, `128m` limit) — Production React bundle served on `:5173`
- **On Windows Host (Native Python):**
  - `ai-engine/cpu-pipeline/run_pipeline.py` runs natively on the host CPU (avoiding multi-GB PyTorch/OpenCV Docker images) and connects to `rtsp://localhost:8554/traffic` and PostgreSQL on `localhost:5432`.

---

## Startup & Shutdown Commands (Windows PowerShell)

### 1. Start Core Docker Stack
```powershell
cd "c:\Users\darshan Ausarkar\Desktop\vehicle-analytics"
docker compose up -d --build
docker compose ps
```

### 2. Stream Sample Video & Run CPU AI Engine
In **Terminal 1** (publish sample video to MediaMTX):
```powershell
.\scripts\stream-sample.ps1 -VideoPath ".\sample-media\car-detection.mp4"
```
In **Terminal 2** (run AI detection, tracking, color, line crossing, and PostgreSQL persistence):
```powershell
python .\ai-engine\cpu-pipeline\run_pipeline.py --publish-annotated
```

### 3. Open Dashboard & Verify Health
- Dashboard UI: `http://localhost:5173`
- Backend Health: `http://localhost:5000/api/health`

### 4. Stop Everything Cleanly
```powershell
# Press Ctrl+C in Terminal 1 & Terminal 2, then stop Docker containers (preserves pgdata volume):
docker compose down
```
*(Use `docker compose down -v` only if you intentionally want to wipe the PostgreSQL database volume.)*
