from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import datetime, timezone

import cv2
import numpy as np
from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile

from app.class_mapping import UNSUPPORTED_CATEGORIES, map_detection_class, suggest_best_category
from app.config import settings
from app.detection_service import run_detection
from app.model_loader import model_state
from app.schemas import HealthResponse, ModelInfoResponse, VerificationReport
from app.verification_engine import verify_before_after


@asynccontextmanager
async def lifespan(_app: FastAPI):
    model_state.load_once()
    yield


app = FastAPI(
    title="Samadhan Setu – AI Before/After Verification Service",
    version=settings.service_version,
    lifespan=lifespan,
)


def verify_service_key(x_ai_service_key: str | None = Header(default=None)) -> None:
    if not settings.api_key:
        # In local development without a configured key, allow requests explicitly
        return
    if not x_ai_service_key or x_ai_service_key.strip() != settings.api_key:
        raise HTTPException(status_code=401, detail="Invalid or missing X-AI-Service-Key header.")


@app.get("/ai/health", response_model=HealthResponse)
def health() -> HealthResponse:
    return HealthResponse(
        status="ok",
        service=settings.service_name,
        version=settings.service_version,
        model_loaded=model_state.model_loaded,
        model_version=model_state.model_version,
        inference_mode="YOLO_AND_OPENCV" if model_state.model_loaded else "OPENCV_DEGRADED_MODE",
    )


@app.get("/ai/model-info", response_model=ModelInfoResponse, dependencies=[Depends(verify_service_key)])
def model_info() -> ModelInfoResponse:
    return ModelInfoResponse(
        model_loaded=model_state.model_loaded,
        model_path=model_state.model_path,
        model_version=model_state.model_version,
        classes=model_state.classes,
        framework=model_state.framework,
        degraded_reason=model_state.degraded_reason,
    )


@app.post("/ai/verify", response_model=VerificationReport, dependencies=[Depends(verify_service_key)])
async def verify(
    complaint_id: str = Form(...),
    before_image: UploadFile = File(...),
    after_image: UploadFile = File(...),
) -> VerificationReport:
    allowed = {"image/jpeg", "image/png", "image/webp"}
    if before_image.content_type and before_image.content_type not in allowed:
        raise HTTPException(status_code=400, detail=f"Unsupported before_image type: {before_image.content_type}")
    if after_image.content_type and after_image.content_type not in allowed:
        raise HTTPException(status_code=400, detail=f"Unsupported after_image type: {after_image.content_type}")

    before_bytes = await before_image.read()
    after_bytes = await after_image.read()
    if len(before_bytes) > settings.max_image_bytes or len(after_bytes) > settings.max_image_bytes:
        raise HTTPException(status_code=413, detail="Image exceeds MAX_IMAGE_BYTES limit.")

    return verify_before_after(
        complaint_id=complaint_id.strip(),
        before_bytes=before_bytes,
        after_bytes=after_bytes,
    )


@app.post("/ai/detect", dependencies=[Depends(verify_service_key)])
async def detect(image: UploadFile = File(...)) -> dict:
    """Single-image civic grievance detection endpoint for citizen complaint upload."""
    allowed = {"image/jpeg", "image/jpg", "image/png", "image/webp"}
    if image.content_type and image.content_type.lower() not in allowed:
        raise HTTPException(status_code=400, detail=f"Unsupported image type: {image.content_type}")

    img_bytes = await image.read()
    if len(img_bytes) > settings.max_image_bytes:
        raise HTTPException(status_code=413, detail="Image exceeds MAX_IMAGE_BYTES limit.")

    arr = np.frombuffer(img_bytes, dtype=np.uint8)
    img_bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img_bgr is None:
        raise HTTPException(status_code=400, detail="Could not decode uploaded image.")

    h, w = img_bgr.shape[:2]
    det_items, model_loaded = run_detection(img_bgr)
    timestamp = datetime.now(timezone.utc).isoformat()

    if not model_loaded:
        return {
            "success": False,
            "ai_status": "model_not_loaded",
            "model_version": model_state.model_version,
            "detection_timestamp": timestamp,
            "image_size": {"width": w, "height": h},
            "detections": [],
            "suggested_category": None,
            "suggested_category_id": None,
            "suggested_department": None,
            "suggested_department_id": None,
            "supported_classes": list(model_state.classes.values()),
            "unsupported_categories": UNSUPPORTED_CATEGORIES,
            "message": model_state.degraded_reason or "Trained YOLO weights are not loaded.",
        }

    formatted_detections: list[dict] = []
    for item in det_items:
        mapping = map_detection_class(item.class_name)
        x1, y1, x2, y2 = item.bbox_xyxy.x1, item.bbox_xyxy.y1, item.bbox_xyxy.x2, item.bbox_xyxy.y2
        formatted_detections.append(
            {
                "class_id": item.class_id,
                "class_name": item.class_name,
                "display_name": mapping.display_name if mapping else item.class_name,
                "confidence": item.confidence,
                "bounding_box": {
                    "x": round(x1, 1),
                    "y": round(y1, 1),
                    "width": round(max(0.0, x2 - x1), 1),
                    "height": round(max(0.0, y2 - y1), 1),
                },
                "bbox_norm": {
                    "x1": item.bbox_norm.x1,
                    "y1": item.bbox_norm.y1,
                    "x2": item.bbox_norm.x2,
                    "y2": item.bbox_norm.y2,
                },
                "category_id": mapping.category_id if mapping else None,
                "department_id": mapping.department_id if mapping else None,
            }
        )

    formatted_detections.sort(key=lambda d: d["confidence"], reverse=True)
    best = suggest_best_category(formatted_detections)

    return {
        "success": True,
        "ai_status": "completed",
        "model_version": model_state.model_version,
        "detection_timestamp": timestamp,
        "image_size": {"width": w, "height": h},
        "detections": formatted_detections,
        "suggested_category": best.subcategory if best else None,
        "suggested_category_id": best.category_id if best else None,
        "suggested_department": best.department_name if best else None,
        "suggested_department_id": best.department_id if best else None,
        "top_confidence": formatted_detections[0]["confidence"] if formatted_detections else None,
        "supported_classes": list(model_state.classes.values()),
        "unsupported_categories": UNSUPPORTED_CATEGORIES,
    }
