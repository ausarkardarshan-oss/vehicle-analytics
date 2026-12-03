# Vehicle Detection & Two-Wheeler Handling (Phase 5)

## Model & COCO Vehicle Class Mapping

The local CPU pipeline uses **Ultralytics `YOLOv8n`** (`ai-engine/models/yolov8n.pt`, 6.2 MB) pretrained on the 80-class COCO dataset.

| COCO ID | COCO Label | Mapped Category | Dashboard Group |
| :--- | :--- | :--- | :--- |
| `1` | `bicycle` | `Bicycle` | Two-Wheelers |
| `2` | `car` | `Car` | Cars |
| `3` | `motorcycle` | `Motorcycle` | Two-Wheelers |
| `5` | `bus` | `Bus` | Buses |
| `7` | `truck` | `Truck` | Trucks |

### Scooter vs. Motorcycle Transparency
Standard COCO-pretrained `YOLOv8n` identifies both motorcycles and scooters under COCO class `3` (`motorcycle`). It does **not** separate scooters as an independent class. In analytics and KPI cards, both `Motorcycle` and `Bicycle` are grouped under **Total Two-Wheelers**, while preserving their exact detected class (`Motorcycle` or `Bicycle`) in event records. Distinguishing scooters separately would require fine-tuning or replacing `yolov8n.pt` with a scooter-annotated traffic model.

### CPU Optimization for Small Two-Wheelers
- Inference resolution (`imgsz`) increased cleanly from `416` to `480` in `ai-engine/configs/pipeline_config.yaml` to improve recall on smaller two-wheelers without overloading an Intel Core i3 CPU.
- Per-class confidence thresholds (`class_thresholds`):
  - `Bicycle`: `0.28`
  - `Motorcycle`: `0.28`
  - `Car`: `0.35`
  - `Bus`: `0.38`
  - `Truck`: `0.38`
