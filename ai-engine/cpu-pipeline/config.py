"""Configuration loader for the local CPU vehicle analytics pipeline."""

from dataclasses import dataclass, field
import os
from pathlib import Path
from typing import Dict, Tuple

from dotenv import load_dotenv
import yaml


PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_CONFIG_PATH = PROJECT_ROOT / "ai-engine" / "configs" / "pipeline_config.yaml"


@dataclass
class PipelineConfig:
    rtsp_url: str = "rtsp://localhost:8554/traffic"
    rtsp_transport: str = "tcp"
    reconnect_delay_sec: float = 2.0
    max_reconnect_delay_sec: float = 15.0
    read_failure_threshold: int = 10

    input_width: int = 640
    input_height: int = 360
    frame_skip: int = 2
    cpu_threads: int = 2

    model_path: str = str(PROJECT_ROOT / "ai-engine" / "models" / "yolov8n.pt")
    imgsz: int = 480
    confidence_threshold: float = 0.35
    iou_threshold: float = 0.45
    vehicle_classes: Dict[int, str] = field(
        default_factory=lambda: {
            1: "Bicycle",
            2: "Car",
            3: "Motorcycle",
            5: "Bus",
            7: "Truck",
        }
    )
    class_thresholds: Dict[str, float] = field(
        default_factory=lambda: {
            "Bicycle": 0.28,
            "Motorcycle": 0.28,
            "Car": 0.35,
            "Bus": 0.38,
            "Truck": 0.38,
        }
    )

    track_max_age: int = 8
    track_min_hits: int = 2
    track_iou_threshold: float = 0.25
    track_max_history: int = 20

    line_p1: Tuple[float, float] = (0.0, 0.60)
    line_p2: Tuple[float, float] = (1.0, 0.60)
    incoming_side: str = "positive"

    pg_host: str = "localhost"
    pg_port: int = 5432
    pg_db: str = "vehicle_analytics"
    pg_user: str = "vehicle_user"
    pg_password: str = ""


def load_config(config_path: Path | None = None) -> PipelineConfig:
    """Load configuration from `.env` and `pipeline_config.yaml`."""
    load_dotenv(PROJECT_ROOT / ".env", override=False)

    cfg_file = config_path or DEFAULT_CONFIG_PATH
    raw: dict = {}
    if cfg_file.exists():
        with open(cfg_file, "r", encoding="utf-8") as f:
            raw = yaml.safe_load(f) or {}

    stream_cfg = raw.get("stream", {})
    proc_cfg = raw.get("processing", {})
    det_cfg = raw.get("detection", {})
    trk_cfg = raw.get("tracking", {})
    cnt_cfg = raw.get("counting", {})

    env_y_ratio = os.getenv("COUNT_LINE_Y_RATIO")
    if env_y_ratio is not None and env_y_ratio.strip() != "":
        y_val = float(env_y_ratio)
        line_p1 = (0.0, y_val)
        line_p2 = (1.0, y_val)
    else:
        raw_p1 = cnt_cfg.get("line_p1", [0.0, 0.60])
        raw_p2 = cnt_cfg.get("line_p2", [1.0, 0.60])
        line_p1 = (float(raw_p1[0]), float(raw_p1[1]))
        line_p2 = (float(raw_p2[0]), float(raw_p2[1]))

    raw_model = os.getenv("YOLO_MODEL") or det_cfg.get("model_path", "ai-engine/models/yolov8n.pt")
    model_path = Path(raw_model)
    if not model_path.is_absolute():
        # If only a filename like "yolov8n.pt" was provided in .env, store inside ai-engine/models/
        if len(model_path.parts) == 1:
            model_path = PROJECT_ROOT / "ai-engine" / "models" / model_path
        else:
            model_path = PROJECT_ROOT / model_path

    raw_classes = det_cfg.get(
        "vehicle_classes",
        {1: "Bicycle", 2: "Car", 3: "Motorcycle", 5: "Bus", 7: "Truck"},
    )
    vehicle_classes = {int(k): str(v) for k, v in raw_classes.items()}

    raw_cls_thresh = det_cfg.get(
        "class_thresholds",
        {"Bicycle": 0.28, "Motorcycle": 0.28, "Car": 0.35, "Bus": 0.38, "Truck": 0.38},
    )
    class_thresholds = {str(k): float(v) for k, v in raw_cls_thresh.items()}

    return PipelineConfig(
        rtsp_url=os.getenv("RTSP_URL", stream_cfg.get("rtsp_url", "rtsp://localhost:8554/traffic")),
        rtsp_transport=stream_cfg.get("rtsp_transport", "tcp"),
        reconnect_delay_sec=float(stream_cfg.get("reconnect_delay_sec", 2.0)),
        max_reconnect_delay_sec=float(stream_cfg.get("max_reconnect_delay_sec", 15.0)),
        read_failure_threshold=int(stream_cfg.get("read_failure_threshold", 10)),
        input_width=int(os.getenv("INPUT_WIDTH", proc_cfg.get("input_width", 640))),
        input_height=int(os.getenv("INPUT_HEIGHT", proc_cfg.get("input_height", 360))),
        frame_skip=max(1, int(os.getenv("FRAME_SKIP", proc_cfg.get("frame_skip", 2)))),
        cpu_threads=max(1, int(proc_cfg.get("cpu_threads", 2))),
        model_path=str(model_path),
        imgsz=int(det_cfg.get("imgsz", 480)),
        confidence_threshold=float(
            os.getenv("CONFIDENCE_THRESHOLD", det_cfg.get("confidence_threshold", 0.35))
        ),
        iou_threshold=float(det_cfg.get("iou_threshold", 0.45)),
        vehicle_classes=vehicle_classes,
        class_thresholds=class_thresholds,
        track_max_age=int(trk_cfg.get("max_age", 8)),
        track_min_hits=int(trk_cfg.get("min_hits", 2)),
        track_iou_threshold=float(trk_cfg.get("iou_threshold", 0.25)),
        track_max_history=int(trk_cfg.get("max_history", 20)),
        line_p1=line_p1,
        line_p2=line_p2,
        incoming_side=str(cnt_cfg.get("incoming_side", "positive")),
        pg_host=os.getenv("POSTGRES_HOST", "localhost"),
        pg_port=int(os.getenv("POSTGRES_PORT", "5432")),
        pg_db=os.getenv("POSTGRES_DB", "vehicle_analytics"),
        pg_user=os.getenv("POSTGRES_USER", "vehicle_user"),
        pg_password=os.getenv("POSTGRES_PASSWORD", ""),
    )
