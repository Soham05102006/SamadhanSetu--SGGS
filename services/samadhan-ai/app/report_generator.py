from __future__ import annotations

from app.schemas import (
    DefectVerificationSummary,
    DetectionItem,
    ImageQualityReport,
    Recommendation,
    VerificationReport,
    VisualComparisonReport,
)


def build_verification_report(
    *,
    complaint_id: str,
    model_version: str,
    model_loaded: bool,
    before_quality: ImageQualityReport,
    after_quality: ImageQualityReport,
    before_detections: list[DetectionItem],
    after_detections: list[DetectionItem],
    visual_comparison: VisualComparisonReport,
    degraded_reason: str | None = None,
) -> VerificationReport:
    limitations: list[str] = []
    inference_mode = "YOLO_AND_OPENCV" if model_loaded else "OPENCV_DEGRADED_MODE"

    if not before_quality.readable or not after_quality.readable:
        return VerificationReport(
            complaint_id=complaint_id,
            model_version=model_version,
            model_loaded=model_loaded,
            inference_mode=inference_mode,
            before_detections=before_detections,
            after_detections=after_detections,
            before_quality=before_quality,
            after_quality=after_quality,
            visual_comparison=visual_comparison,
            defect_summary=DefectVerificationSummary(
                mode=inference_mode,
                model_loaded=model_loaded,
            ),
            limitations=["One or both required images are missing or unreadable."],
            ai_recommendation="insufficient_evidence",
            officer_summary="Insufficient evidence: original or completion photograph is missing or unreadable.",
            human_review_required=True,
        )

    if before_quality.issues:
        limitations.extend([f"Before image: {i}" for i in before_quality.issues])
    if after_quality.issues:
        limitations.extend([f"After image: {i}" for i in after_quality.issues])
    if not visual_comparison.correspondence_reliable:
        limitations.append("Visual alignment correspondence is unreliable; images may be taken from different angles or lighting.")

    if not model_loaded:
        limitations.append(degraded_reason or "YOLO model weights are not loaded; defect detection did not run.")
        return VerificationReport(
            complaint_id=complaint_id,
            model_version=model_version,
            model_loaded=False,
            inference_mode="OPENCV_DEGRADED_MODE",
            before_detections=[],
            after_detections=[],
            before_quality=before_quality,
            after_quality=after_quality,
            visual_comparison=visual_comparison,
            defect_summary=DefectVerificationSummary(
                mode="OPENCV_DEGRADED_MODE",
                model_loaded=False,
            ),
            limitations=limitations,
            ai_recommendation="inconclusive",
            officer_summary=(
                "YOLO model is not loaded (running in OpenCV-only degraded mode). "
                "Image quality and alignment checks completed; manual officer inspection is required."
            ),
            human_review_required=True,
        )

    before_classes = sorted({d.class_name for d in before_detections})
    after_classes = sorted({d.class_name for d in after_detections})
    remaining = sorted(set(before_classes).intersection(after_classes))
    before_cnt = len(before_detections)
    after_cnt = len(after_detections)

    improvement: bool | None = None
    recommendation: Recommendation = "inconclusive"
    summary = ""

    if before_cnt == 0 and after_cnt == 0:
        recommendation = "inconclusive"
        summary = "No trained defect classes were detected in either photograph. Manual officer review required."
    elif after_cnt > 0 and after_cnt >= before_cnt:
        improvement = False
        recommendation = "possibly_incomplete"
        summary = (
            f"Defect(s) remain visible in the completion photo ({after_cnt} after vs {before_cnt} before: "
            f"{', '.join(after_classes)}). Work may be incomplete — officer review required."
        )
    elif before_cnt > 0 and after_cnt == 0:
        improvement = True
        if not visual_comparison.correspondence_reliable or after_quality.is_blurry or after_quality.is_low_resolution:
            recommendation = "inconclusive"
            summary = (
                f"Before photo showed {before_cnt} defect(s) and completion photo showed none, "
                "but image correspondence or quality is limited. Officer should verify the photo matches the site."
            )
        else:
            recommendation = "likely_completed"
            summary = (
                f"Improvement detected: {before_cnt} defect(s) in the original photo ({', '.join(before_classes)}) "
                "and 0 corresponding detections in the completion photo. Officer review required before closing."
            )
    else:
        improvement = True
        recommendation = "possibly_incomplete"
        summary = (
            f"Partial reduction detected ({before_cnt} defect(s) before -> {after_cnt} after). "
            "Officer should verify whether remaining defects are acceptable."
        )

    return VerificationReport(
        complaint_id=complaint_id,
        model_version=model_version,
        model_loaded=True,
        inference_mode="YOLO_AND_OPENCV",
        before_detections=before_detections,
        after_detections=after_detections,
        before_quality=before_quality,
        after_quality=after_quality,
        visual_comparison=visual_comparison,
        defect_summary=DefectVerificationSummary(
            mode="YOLO_AND_OPENCV",
            model_loaded=True,
            defects_before_count=before_cnt,
            defects_after_count=after_cnt,
            defect_classes_before=before_classes,
            defect_classes_after=after_classes,
            remaining_defects=remaining,
            improvement_observed=improvement,
        ),
        limitations=limitations,
        ai_recommendation=recommendation,
        officer_summary=summary,
        human_review_required=True,
    )
