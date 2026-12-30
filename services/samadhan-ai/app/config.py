import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Settings:
    service_name: str = "samadhan-ai-verifier"
    service_version: str = "1.0.0"
    api_key: str = os.getenv("AI_SERVICE_API_KEY", "").strip()
    model_path: str = os.getenv("YOLO_MODEL_PATH", str(Path(__file__).resolve().parent.parent / "models" / "best.pt"))
    model_version: str = os.getenv("YOLO_MODEL_VERSION", "samadhan-yolov8n-v1")
    confidence_threshold: float = float(os.getenv("YOLO_CONF_THRESHOLD", "0.25"))
    iou_threshold: float = float(os.getenv("YOLO_IOU_THRESHOLD", "0.45"))
    max_image_bytes: int = int(os.getenv("MAX_IMAGE_BYTES", str(10 * 1024 * 1024)))
    min_blur_variance: float = float(os.getenv("MIN_BLUR_VARIANCE", "35.0"))
    min_resolution_px: int = int(os.getenv("MIN_RESOLUTION_PX", "200"))


settings = Settings()
