# Internship Project Demonstration Script

Use this 5-minute walkthrough script when presenting the **Real-Time Vehicle Analytics Pipeline**.

---

## Pre-Demo Preparation (2 Minutes Before)
1. Ensure **Docker Desktop** is running.
2. Start the 4-container stack:
   ```powershell
   cd "c:\Users\darshan Ausarkar\Desktop\vehicle-analytics"
   docker compose up -d
   docker compose ps
   ```
3. Open **http://localhost:5173** in your browser.

---

## Live Demo Flow

### Step 1: Architecture & Hardware Adaptation (1 Minute)
- Explain the problem: converting raw live RTSP traffic video into structured vehicle counts, types, color estimates, and directional analytics.
- Explain the engineering constraint: local development runs on an **Intel Core i3 / 8 GB RAM Windows laptop without an NVIDIA GPU**, so the active pipeline uses **OpenCV + YOLOv8n (CPU) + pure-NumPy SORT**, while [ai-engine/deepstream/](../ai-engine/deepstream/) prepares the **NVIDIA DeepStream 7.1** (`nvinfer`, `NvDCF`, `nvdsanalytics`) deployment path for Linux GPU servers.

### Step 2: Live Video Ingestion via MediaMTX & FFmpeg (1 Minute)
- In **Terminal 1**, start streaming the sample traffic feed:
  ```powershell
  .\scripts\stream-sample.ps1 -VideoPath ".\sample-media\car-detection.mp4"
  ```
- Switch to the **Live Stream** tab in the dashboard (`http://localhost:5173`) to show the status flip to **Live**, bytes increasing, and the live HLS video feed.

### Step 3: Live AI Detection, Tracking, Color & Line Crossing (1.5 Minutes)
- In **Terminal 2**, start the unified CPU AI engine (publishing annotated boxes too):
  ```powershell
  python .\ai-engine\cpu-pipeline\run_pipeline.py --show --publish-annotated
  ```
- Point out on the live video window (and in the terminal event logs):
  - YOLOv8n bounding boxes and vehicle classes
  - Persistent SORT tracking IDs (`#1`, `#2`, ...) across frames
  - Estimated vehicle color (`White`, `Red`, etc.) with documented lighting/shadow caveats
  - The yellow virtual counting line triggering `Incoming` / `Outgoing` events **only once** per vehicle ID (`[COUNTED]`).

### Step 4: PostgreSQL Persistence & Dashboard Analytics (1.5 Minutes)
- Show real-time updates on the **Overview** tab in **http://localhost:5173** (auto-refreshing every 5 seconds):
  - KPI cards (`Total Vehicles`, `Cars`, `Motorcycles`, `Buses`, `Trucks`)
  - Type Distribution, Color Distribution, Incoming vs. Outgoing donut, and Daily Trend charts
  - Paginated **Recent Vehicle Events** table and interactive filters (`Direction`, `Vehicle Type`, `Color`, `From/To`).
- Optional terminal proof of database persistence:
  ```powershell
  docker exec vehicle-postgres psql -U vehicle_user -d vehicle_analytics -c "SELECT id, tracking_id, vehicle_type, vehicle_color, direction, confidence FROM vehicle_events ORDER BY id DESC LIMIT 5;"
  ```

### Step 5: Wrap-Up & Shutdown
- Press `q` in the OpenCV window, `Ctrl+C` in Terminal 1, and optionally stop Docker services with `docker compose down` (database data persists in `pgdata`).
