"""CPU-optimized YOLOv8 vehicle detector."""

from dataclasses import dataclass
import logging
from pathlib import Path
from typing import Dict, List, Tuple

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
        confidence_threshold: float = 0.40,
        iou_threshold: float = 0.45,
        imgsz: int = 416,
        cpu_threads: int = 2,
    ) -> None:
        torch.set_num_threads(cpu_threads)
        self.model_path = Path(model_path)
        self.model_path.parent.mkdir(parents=True, exist_ok=True)
        self.vehicle_classes = vehicle_classes
        self.target_class_ids = sorted(vehicle_classes.keys())
        self.confidence_threshold = confidence_threshold
        self.iou_threshold = iou_threshold
        self.imgsz = imgsz

        logger.info("Loading YOLO model on CPU from: %s", self.model_path)
        self.model = YOLO(str(self.model_path))
        self.model.to("cpu")

    def detect(self, frame: np.ndarray) -> List[Detection]:
        """Run CPU inference on a BGR frame and return filtered vehicle detections."""
        results = self.model.predict(
            source=frame,
            imgsz=self.imgsz,
            conf=self.confidence_threshold,
            iou=self.iou_threshold,
            classes=self.target_class_ids,
            device="cpu",
            verbose=False,
        )

        detections: List[Detection] = []
        if not results:
            return detections

        boxes = results[0].boxes
        if boxes is None or len(boxes) == 0:
            return detections

        xyxy_list = boxes.xyxy.cpu().numpy()
        conf_list = boxes.conf.cpu().numpy()
        cls_list = boxes.cls.cpu().numpy().astype(int)

        for xyxy, conf, cls_id in zip(xyxy_list, conf_list, cls_list):
            vehicle_type = self.vehicle_classes.get(int(cls_id))
            if not vehicle_type:
                continue
            x1, y1, x2, y2 = (int(v) for v in xyxy)
            detections.append(
                Detection(
                    bbox=(x1, y1, x2, y2),
                    class_id=int(cls_id),
                    vehicle_type=vehicle_type,
                    confidence=float(conf),
                )
            )
        return detections
