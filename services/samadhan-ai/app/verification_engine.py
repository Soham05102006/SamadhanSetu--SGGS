from __future__ import annotations

from app.detection_service import run_detection
from app.image_comparison import assess_image_quality, compare_images_orb, decode_image
from app.model_loader import model_state
from app.report_generator import build_verification_report
from app.schemas import VerificationReport


def verify_before_after(
    complaint_id: str,
    before_bytes: bytes | None,
    after_bytes: bytes | None,
) -> VerificationReport:
    before_img = decode_image(before_bytes) if before_bytes else None
    after_img = decode_image(after_bytes) if after_bytes else None

    before_quality = assess_image_quality(before_img)
    after_quality = assess_image_quality(after_img)

    before_detections = []
    after_detections = []
    yolo_ran = False

    if before_img is not None and after_img is not None and model_state.model_loaded:
        before_detections, yolo_ran = run_detection(before_img)
        after_detections, _ = run_detection(after_img)

    visual_comparison = compare_images_orb(before_img, after_img)

    return build_verification_report(
        complaint_id=complaint_id,
        model_version=model_state.model_version,
        model_loaded=yolo_ran,
        before_quality=before_quality,
        after_quality=after_quality,
        before_detections=before_detections,
        after_detections=after_detections,
        visual_comparison=visual_comparison,
        degraded_reason=model_state.degraded_reason,
    )
