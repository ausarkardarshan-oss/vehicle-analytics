# NVIDIA DeepStream Integration Guide (Phase 10 – GPU Target Architecture)

> **Current Execution Status:** **PENDING COMPATIBLE NVIDIA GPU HARDWARE.**  
> This module has **not** been executed or tested on the local development laptop (Windows 10 Home, Intel Core i3-6006U, Intel HD 520, no NVIDIA GPU). Local development and testing use [ai-engine/cpu-pipeline/](../cpu-pipeline/).

---

## 1. Local CPU vs. NVIDIA DeepStream Component Mapping

| Pipeline Stage | Local CPU Implementation (Active) | DeepStream GPU Implementation (Prepared) |
| :--- | :--- | :--- |
| **Video Ingestion** | `OpenCV VideoCapture` (`stream_reader.py`) | GStreamer `rtspsrc` + `nvv4l2decoder` + `nvstreammux` |
| **Primary Vehicle Detection** | Ultralytics `YOLOv8n` on CPU (`detector.py`) | `nvinfer` (PGIE, TensorRT FP16/INT8 engine from ONNX) |
| **Multi-Object Tracking** | Pure-NumPy `SORT` (`tracker.py`) | `nvtracker` using `NvDCF` (`libnvds_nvdcf.so`) |
| **Vehicle Color Classification** | Inner-ROI HSV analysis (`color_classifier.py`) | `nvinfer` (SGIE classifier on PGIE crops, `process-mode=2`) |
| **Line Crossing & Direction** | `VirtualLineCounter` (`line_counter.py`) | `nvdsanalytics` (`[line-crossing-stream-0]`) |
| **Event Persistence** | `AsyncDatabaseWriter` → PostgreSQL (`db_writer.py`) | Pad probe on `nvdsanalytics` → same `vehicle_events` table (`source_mode='deepstream'`) |

---

## 2. Official DeepStream 7.1 Compatibility Requirements

Before installing or running DeepStream on a target machine, verify every requirement below:

### Option A: Discrete NVIDIA GPU (x86_64 Linux Server / Workstation / Cloud VM)
- **OS:** Ubuntu `22.04 LTS` (Windows is **not** natively supported for DeepStream)
- **CUDA Toolkit:** `12.6`
- **TensorRT:** `10.4` (`10.4.0.26`)
- **NVIDIA Display Driver:**
  - Data Center / Tesla GPUs (T4, L4, A10G, A100): Driver **`535.183.06` or later**
  - GeForce RTX / GTX / Quadro GPUs: Driver **`560.35.03` or later**
- **GStreamer:** `1.20.3` (included in Ubuntu 22.04 / NGC containers)

### Option B: NVIDIA Jetson Edge Hardware (Orin Series)
- **JetPack SDK:** JetPack `6.1 GA` / `6.2` (L4T `R36.4+`, Ubuntu `22.04 LTS`)
- **CUDA / TensorRT:** CUDA `12.6`, TensorRT `10.3+`

---

## 3. Recommended Hardware / Cloud GPU Options

Do **not** pull NVIDIA NGC images (`nvcr.io/nvidia/deepstream:7.1-triton-multiarch`, several GB) on the 8 GB Windows laptop. Instead, run `ai-engine/deepstream/` on one of:

1. **AWS EC2:** `g4dn.xlarge` (NVIDIA T4, 16 GB VRAM) or `g5.xlarge` (NVIDIA A10G) with Ubuntu 22.04 Deep Learning AMI.
2. **Google Cloud (GCP):** `g2-standard-4` (NVIDIA L4) or `n1-standard-4` + NVIDIA T4 with Ubuntu 22.04.
3. **Azure:** `Standard_NC4as_T4_v3` (NVIDIA T4).
4. **On-Premise Linux Workstation / Jetson Orin:** Local Ubuntu 22.04 box with an RTX GPU + NVIDIA Container Toolkit.

---

## 4. Configuration Files Prepared

- [dstest_pgie_vehicle_detector.txt](configs/dstest_pgie_vehicle_detector.txt) — Primary `nvinfer` YOLO vehicle detector config (`Car`, `Motorcycle`, `Bus`, `Truck`).
- [dstest_sgie_vehicle_color.txt](configs/dstest_sgie_vehicle_color.txt) — Secondary `nvinfer` vehicle color classifier config (`White`, `Black`, `Silver`, `Gray`, `Red`, `Blue`, `Green`, `Yellow`, `Other`).
- [dstest_tracker_config.txt](configs/dstest_tracker_config.txt) & [config_tracker_NvDCF_perf.yml](configs/config_tracker_NvDCF_perf.yml) — `nvtracker` + `NvDCF` configuration.
- [config_nvdsanalytics.txt](configs/config_nvdsanalytics.txt) — Virtual line-crossing analytics rules (`Incoming` / `Outgoing`).
- [labels_vehicles.txt](configs/labels_vehicles.txt) & [labels_colors.txt](configs/labels_colors.txt) — Standardized labels matching `database/init.sql`.
- [deepstream_pipeline.py](deepstream_pipeline.py) — GStreamer + `pyds` pad-probe pipeline feeding the same PostgreSQL `vehicle_events` schema (`source_mode='deepstream'`) so the existing Node.js Backend and React Dashboard work without modification.

---

## 5. Future Execution Steps (On Compatible NVIDIA GPU Host Only)

1. Export YOLOv8n to ONNX on the target machine (`yolo export model=yolov8n.pt format=onnx opset=17 dynamic=False imgsz=640`).
2. Launch NVIDIA DeepStream container with GPU passthrough and mount this repo:
   ```bash
   docker run --gpus all -it --rm --net=host \
     -v $(pwd):/workspace \
     nvcr.io/nvidia/deepstream:7.1-triton-multiarch
   ```
3. Point `POSTGRES_HOST` in `.env` to your PostgreSQL host and run:
   ```bash
   python3 /workspace/ai-engine/deepstream/deepstream_pipeline.py
   ```
