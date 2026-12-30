from __future__ import annotations

import numpy as np

from app.config import settings
from app.model_loader import model_state
from app.schemas import BoundingBox, DetectionItem


def run_detection(image_bgr: np.ndarray) -> tuple[list[DetectionItem], bool]:
    """
    Runs YOLO detection when model weights are loaded.
    Returns (detections, model_loaded_flag). Never fabricates detections in degraded mode.
    """
    if not model_state.model_loaded or model_state.model is None:
        return [], False

    h, w = image_bgr.shape[:2]
    if h == 0 or w == 0:
        return [], True

    results = model_state.model.predict(
        source=image_bgr,
        conf=settings.confidence_threshold,
        iou=settings.iou_threshold,
        verbose=False,
    )
    items: list[DetectionItem] = []
    if not results:
        return items, True

    r = results[0]
    boxes = getattr(r, "boxes", None)
    if boxes is None:
        return items, True

    for box in boxes:
        xyxy = box.xyxy[0].tolist()
        x1, y1, x2, y2 = [float(v) for v in xyxy]
        cls_id = int(box.cls[0].item())
        conf = float(box.conf[0].item())
        cls_name = model_state.classes.get(cls_id, f"class_{cls_id}")
        items.append(
            DetectionItem(
                class_id=cls_id,
                class_name=cls_name,
                confidence=round(conf, 4),
                bbox_xyxy=BoundingBox(x1=round(x1, 1), y1=round(y1, 1), x2=round(x2, 1), y2=round(y2, 1)),
                bbox_norm=BoundingBox(
                    x1=round(max(0.0, min(1.0, x1 / w)), 4),
                    y1=round(max(0.0, min(1.0, y1 / h)), 4),
                    x2=round(max(0.0, min(1.0, x2 / w)), 4),
                    y2=round(max(0.0, min(1.0, y2 / h)), 4),
                ),
            )
        )
    return items, True
