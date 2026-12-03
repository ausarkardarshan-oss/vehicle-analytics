"""CPU-optimized YOLOv8 vehicle detector with two-wheeler friendly thresholds."""

from dataclasses import dataclass
import logging
from pathlib import Path
from typing import Dict, List, Optional, Tuple

import numpy as np
import torch
from ultralytics import YOLO

logger = logging.getLogger(__name__)


@dataclass
class Detection:
    bbox: Tuple[int, int, int, int]  # (x1, y1, x2, y2)
    class_id: int
    vehicle_type: str
    confidence: float


class VehicleDetector:
    """Wraps Ultralytics YOLOv8 for lightweight CPU vehicle detection."""

    def __init__(
        self,
        model_path: str,
        vehicle_classes: Dict[int, str],
        confidence_threshold: float = 0.35,
        iou_threshold: float = 0.45,
        imgsz: int = 480,
        cpu_threads: int = 2,
        class_thresholds: Optional[Dict[str, float]] = None,
        load_model: bool = True,
    ) -> None:
        torch.set_num_threads(cpu_threads)
        self.model_path = Path(model_path)
        self.model_path.parent.mkdir(parents=True, exist_ok=True)
        self.vehicle_classes = vehicle_classes
        self.target_class_ids = sorted(vehicle_classes.keys())
        self.confidence_threshold = confidence_threshold
        self.iou_threshold = iou_threshold
        self.imgsz = imgsz
        self.class_thresholds = class_thresholds or {}
        self.model = None

        if load_model:
            logger.info("Loading YOLO model on CPU from: %s", self.model_path)
            self.model = YOLO(str(self.model_path))
            self.model.to("cpu")

    def effective_threshold(self, vehicle_type: str) -> float:
        """Return per-class confidence threshold, keeping two-wheelers sensitive."""
        base = self.confidence_threshold
        configured = self.class_thresholds.get(vehicle_type, base)
        if vehicle_type in ("Motorcycle", "Bicycle"):
            return max(0.18, min(configured, base - 0.05 if base > 0.25 else base))
        return max(0.18, min(0.95, max(base, configured) if base >= 0.35 else base))

    def filter_boxes(
        self,
        xyxy_list: np.ndarray,
        conf_list: np.ndarray,
        cls_list: np.ndarray,
    ) -> List[Detection]:
        """Convert raw YOLO boxes into filtered Detection objects."""
        detections: List[Detection] = []
        for xyxy, conf, cls_id in zip(xyxy_list, conf_list, cls_list):
            vehicle_type = self.vehicle_classes.get(int(cls_id))
            if not vehicle_type:
                continue
            min_conf = self.effective_threshold(vehicle_type)
            if float(conf) < min_conf:
                continue
            x1, y1, x2, y2 = (int(v) for v in xyxy)
            if x2 <= x1 or y2 <= y1:
                continue
            detections.append(
                Detection(
                    bbox=(x1, y1, x2, y2),
                    class_id=int(cls_id),
                    vehicle_type=vehicle_type,
                    confidence=float(conf),
                )
            )
        return detections

    def detect(self, frame: np.ndarray) -> List[Detection]:
        """Run CPU inference on a BGR frame and return filtered vehicle detections."""
        if self.model is None:
            raise RuntimeError("YOLO model is not loaded.")

        min_predict_conf = min(
            [self.confidence_threshold]
            + [self.effective_threshold(v) for v in self.vehicle_classes.values()]
        )

        results = self.model.predict(
            source=frame,
            imgsz=self.imgsz,
            conf=min_predict_conf,
            iou=self.iou_threshold,
            classes=self.target_class_ids,
            device="cpu",
            verbose=False,
        )

        if not results:
            return []

        boxes = results[0].boxes
        if boxes is None or len(boxes) == 0:
            return []

        return self.filter_boxes(
            boxes.xyxy.cpu().numpy(),
            boxes.conf.cpu().numpy(),
            boxes.cls.cpu().numpy().astype(int),
        )
