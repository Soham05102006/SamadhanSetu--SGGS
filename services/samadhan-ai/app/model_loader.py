from __future__ import annotations

import logging
from pathlib import Path
from typing import Any

from app.config import settings

logger = logging.getLogger("samadhan-ai.model-loader")


class YoloModelState:
    def __init__(self) -> None:
        self.model: Any | None = None
        self.model_loaded: bool = False
        self.model_path: str = settings.model_path
        self.model_version: str = settings.model_version
        self.classes: dict[int, str] = {}
        self.framework: str = "ultralytics-yolo (degraded)"
        self.degraded_reason: str | None = None

    def load_once(self) -> None:
        """Load YOLO checkpoint once at service startup; degrade gracefully if missing."""
        p = Path(self.model_path)
        if not p.exists():
            self.model_loaded = False
            self.degraded_reason = f"Model weights not found at {p}. Running in OPENCV_DEGRADED_MODE."
            logger.warning(self.degraded_reason)
            return

        try:
            from ultralytics import YOLO  # type: ignore[import-not-found]
        except Exception:
            self.model_loaded = False
            self.degraded_reason = "Optional package 'ultralytics' is not installed. Running in OPENCV_DEGRADED_MODE."
            logger.warning(self.degraded_reason)
            return

        try:
            model = YOLO(str(p))
            names = getattr(model, "names", {}) or {}
            self.model = model
            self.classes = {int(k): str(v) for k, v in names.items()}
            self.model_loaded = True
            self.framework = "ultralytics-yolo"
            self.degraded_reason = None
            logger.info("Loaded YOLO model %s (%d classes)", p, len(self.classes))
        except Exception as exc:
            self.model_loaded = False
            self.degraded_reason = f"Failed to load YOLO weights: {exc}"
            logger.exception(self.degraded_reason)


model_state = YoloModelState()
