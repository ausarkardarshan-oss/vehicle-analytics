# Video Streaming Configuration (Phase 1)

## Overview

The video ingestion layer uses **MediaMTX** (running inside Docker) as a lightweight RTSP and HLS media router, paired with **FFmpeg** on the host machine to push a looping MP4 sample video as a simulated IP camera feed.

```text
Sample Traffic MP4
  -> FFmpeg (host PowerShell, -re -stream_loop -1)
  -> MediaMTX (Docker container: RTSP :8554, HLS :8888, API :9997)
  -> Python AI Engine (Phase 2+, reads rtsp://localhost:8554/traffic)
  -> React Dashboard (Phase 8+, previews http://localhost:8888/traffic/index.m3u8)
```

---

## Configuration Files

- **[video-server/mediamtx.yml](../video-server/mediamtx.yml)**
  - `rtspAddress: :8554` with `rtspTransports: [tcp]` for reliable transport across Windows host and WSL2 Docker Desktop.
  - `hlsAddress: :8888` (`lowLatency` HLS) for browser video preview.
  - `api: yes`, `apiAddress: :9997` for querying active stream paths from the backend.
  - `rtmp`, `webrtc`, and `srt` are disabled to minimize memory usage on an 8 GB RAM system.
  - Configured paths: `traffic` (raw feed) and `traffic_annotated` (optional annotated feed).

- **[docker-compose.yml](../docker-compose.yml)**
  - Runs `bluenviron/mediamtx:latest` with `mem_limit: 256m`.

- **[scripts/stream-sample.ps1](../scripts/stream-sample.ps1)**
  - Wraps FFmpeg to stream a local MP4 file continuously to `rtsp://localhost:8554/traffic`.

---

## Commands

### 1. Start MediaMTX
```powershell
docker compose up -d mediamtx
docker logs vehicle-mediamtx --tail 20
```

### 2. Publish a Sample MP4 to MediaMTX
```powershell
.\scripts\stream-sample.ps1 -VideoPath ".\path\to\traffic.mp4"
```
*(Add `-Transcode` if your MP4 uses a non-H.264 codec such as HEVC/AV1.)*

### 3. Verify the Live RTSP Stream
In a second PowerShell window:
```powershell
ffplay -rtsp_transport tcp rtsp://localhost:8554/traffic
```
Or check MediaMTX's API directly:
```powershell
Invoke-RestMethod http://localhost:9997/v3/paths/list | ConvertTo-Json -Depth 5
```

### 4. Stop MediaMTX
```powershell
docker compose down
```
