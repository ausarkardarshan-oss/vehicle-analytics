# System Architecture & Pipeline Flow

## 1. End-to-End System Architecture

```mermaid
flowchart LR
    Cam["Sample MP4 / IP Camera"] -->|"FFmpeg (-re, H.264/TCP)"| MTX["MediaMTX Server\nRTSP :8554 | HLS :8888 | API :9997"]
    MTX -->|"RTSP Stream (traffic)"| AI["Python CPU AI Engine\n(OpenCV + YOLOv8n + SORT + HSV + LineCounter)"]
    AI -->|"Optional Annotated RTSP\n(traffic_annotated)"| MTX
    AI -->|"Async Queue Thread\n(psycopg3 parameterized INSERT)"| PG[("PostgreSQL 16\nvehicle_events")]
    PG -->|"pg Pool Queries"| API["Node.js + Express REST API\nPort :5000"]
    MTX -->|"Stream Status API\n/v3/paths/get/*"| API
    API -->|"JSON REST Responses"| UI["React + Vite Dashboard\nPort :5173 (Nginx / Vite)"]
    MTX -->|"Low-Latency HLS\n(index.m3u8)"| UI
```

### Target GPU Architecture (Prepared in `ai-engine/deepstream/`)
When deployed on a Linux host with a compatible NVIDIA GPU (`Ubuntu 22.04`, `CUDA 12.6`, `TensorRT 10.4`), the Python CPU AI Engine box is replaced by **NVIDIA DeepStream 7.1**:

```mermaid
flowchart LR
    MTX["MediaMTX RTSP :8554"] --> DS1["rtspsrc -> nvv4l2decoder -> nvstreammux"]
    DS1 --> DS2["nvinfer PGIE\n(YOLOv8 TensorRT)"]
    DS2 --> DS3["nvtracker\n(NvDCF)"]
    DS3 --> DS4["nvinfer SGIE\n(Vehicle Color)"]
    DS4 --> DS5["nvdsanalytics\n(Line Crossing)"]
    DS5 -->|"pyds Pad Probe -> AsyncDatabaseWriter"| PG[("PostgreSQL 16\nvehicle_events")]
```

*(Status: Prepared and syntax-checked; GPU execution is **pending compatible NVIDIA GPU hardware**.)*

---

## 2. Local CPU Processing Pipeline Flow

```mermaid
flowchart TD
    A["1. StreamReader\n(RTSP TCP / MP4 + Exponential Backoff Reconnect)"] --> B["2. Frame Preprocessing\n(Resize to 640x360, Frame Skip N=2)"]
    B --> C["3. VehicleDetector\n(YOLOv8n CPU, imgsz=416, Car/Motorcycle/Bus/Truck)"]
    C --> D["4. SortTracker\n(7-State Kalman Filter + Hungarian IoU, min_hits=2, max_age=8)"]
    D --> E["5. VehicleColorClassifier\n(Inner-ROI Crop + HSV + Temporal Majority Vote)"]
    E --> F["6. VirtualLineCounter\n(Segment Intersection + Signed Cross-Product Direction)"]
    F -->|"New Crossing Event"| G["7. AsyncDatabaseWriter\n(Bounded Queue + ON CONFLICT DO NOTHING -> PostgreSQL)"]
    F -->|"Annotated Overlay"| H["8. Optional Display / MP4 / Annotated RTSP Output"]
```
