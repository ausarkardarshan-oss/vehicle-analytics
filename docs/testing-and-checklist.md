# Module Testing Guide & Final Verification Checklist

## 1. How to Test Each Module

### A. Streaming Server (MediaMTX + FFmpeg)
```powershell
docker compose up -d mediamtx
.\scripts\stream-sample.ps1 -VideoPath ".\sample-media\car-detection.mp4"
# In a second terminal:
Invoke-RestMethod http://localhost:9997/v3/paths/get/traffic | Select-Object name, ready, online, bytesReceived
ffplay -rtsp_transport tcp rtsp://localhost:8554/traffic
```

### B. Python AI Engine Unit Tests (Tracker, Color, Line Crossing, Async DB, Stream Recovery)
```powershell
python -m unittest discover -s ai-engine\tests -v
```

### C. Python AI Engine Live Pipeline Test (RTSP -> PostgreSQL)
```powershell
python .\ai-engine\cpu-pipeline\run_pipeline.py --max-frames 350 --save-snapshot ai-engine/output/test_snap.jpg
```

### D. PostgreSQL Schema & Stored Events Check
```powershell
docker exec vehicle-postgres psql -U vehicle_user -d vehicle_analytics -c "\d vehicle_events"
docker exec vehicle-postgres psql -U vehicle_user -d vehicle_analytics -c "SELECT id, tracking_id, vehicle_type, vehicle_color, direction, confidence, source_mode FROM vehicle_events ORDER BY id;"
```

### E. Node.js / Express Backend Tests & Live Health Check
```powershell
cd backend
npm test
# With stack running:
Invoke-RestMethod http://localhost:5000/api/health
Invoke-RestMethod http://localhost:5000/api/analytics/summary
```

### F. React Frontend Build Check
```powershell
cd frontend
npm run build
```

### G. DeepStream Hardware Guard Check (Local Windows Host)
```powershell
python .\ai-engine\deepstream\deepstream_pipeline.py
# Expected on non-GPU Windows: exits with code 2 and clear runtime requirement error
```

---

## 2. Final Testing Checklist

| Check | Status | Notes |
| :--- | :--- | :--- |
| MediaMTX RTSP/HLS/API container starts cleanly | **Passed** | Verified with `MediaMTX v1.22.1` |
| FFmpeg publishes `car-detection.mp4` to RTSP | **Passed** | `ready: true`, `H264`, `768x432` |
| YOLOv8n CPU vehicle detection | **Passed** | Verified on RTSP & MP4 (`Car`, `Bus`) |
| SORT tracking + temporary dropout recovery | **Passed** | 3/3 unit tests + 250-frame video pass |
| Vehicle color estimation (HSV + inner ROI) | **Passed** | 3/3 unit tests + video verification |
| Virtual line crossing + duplicate prevention | **Passed** | 4/4 unit tests + Incoming/Outgoing DB events |
| Stream interruption recovery | **Passed** | `test_stream_recovery.py` passed |
| PostgreSQL schema, indexes & `ON CONFLICT` dedup | **Passed** | `INSERT 0 0` verified on duplicate row |
| Express REST API unit tests & validation (`400`/`404`) | **Passed** | 3/3 unit tests + live HTTP checks |
| React Vite build & Nginx Docker serving | **Passed** | `HTTP 200` on `http://localhost:5173` |
| Full Docker Compose stack (`mediamtx`, `postgres`, `backend`, `frontend`) | **Passed** | All 4 containers running & healthy |
| Interactive browser inspection of React dashboard | **User Verification** | Automated Chrome DevTools unattached (remote debugging disabled); verify visually at `http://localhost:5173` |
| NVIDIA DeepStream live GPU execution | **Pending Hardware** | Configs & `deepstream_pipeline.py` ready; requires Linux + NVIDIA GPU |
