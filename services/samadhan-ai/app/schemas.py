from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field

Recommendation = Literal[
    "likely_completed",
    "possibly_incomplete",
    "inconclusive",
    "insufficient_evidence",
]


class BoundingBox(BaseModel):
    x1: float
    y1: float
    x2: float
    y2: float


class DetectionItem(BaseModel):
    class_id: int
    class_name: str
    confidence: float = Field(ge=0.0, le=1.0)
    bbox_xyxy: BoundingBox
    bbox_norm: BoundingBox


class ImageQualityReport(BaseModel):
    readable: bool
    width: int | None = None
    height: int | None = None
    blur_score: float | None = None
    brightness_mean: float | None = None
    is_blurry: bool = False
    is_low_resolution: bool = False
    issues: list[str] = Field(default_factory=list)


class VisualComparisonReport(BaseModel):
    alignment_method: str = "ORB_HOMOGRAPHY"
    alignment_attempted: bool = False
    good_matches: int = 0
    inliers: int = 0
    inlier_ratio: float | None = None
    correspondence_reliable: bool = False
    visual_change_score: float | None = None
    note: str


class DefectVerificationSummary(BaseModel):
    mode: Literal["YOLO_AND_OPENCV", "OPENCV_DEGRADED_MODE"]
    model_loaded: bool
    defects_before_count: int | None = None
    defects_after_count: int | None = None
    defect_classes_before: list[str] = Field(default_factory=list)
    defect_classes_after: list[str] = Field(default_factory=list)
    remaining_defects: list[str] = Field(default_factory=list)
    improvement_observed: bool | None = None


class VerificationReport(BaseModel):
    complaint_id: str
    model_version: str
    model_loaded: bool
    inference_mode: Literal["YOLO_AND_OPENCV", "OPENCV_DEGRADED_MODE"]
    before_detections: list[DetectionItem] = Field(default_factory=list)
    after_detections: list[DetectionItem] = Field(default_factory=list)
    before_quality: ImageQualityReport
    after_quality: ImageQualityReport
    visual_comparison: VisualComparisonReport
    defect_summary: DefectVerificationSummary
    limitations: list[str] = Field(default_factory=list)
    ai_recommendation: Recommendation
    officer_summary: str
    human_review_required: bool = True
    disclaimer: str = (
        "AI findings are assistive signals only and never automatically resolve a complaint. "
        "Detection confidence is not the probability that a repair succeeded. "
        "An authorized Departmental Officer must make the final decision."
    )
    raw_meta: dict[str, Any] = Field(default_factory=dict)


class HealthResponse(BaseModel):
    status: str
    service: str
    version: str
    model_loaded: bool
    model_version: str
    inference_mode: str


class ModelInfoResponse(BaseModel):
    model_loaded: bool
    model_path: str
    model_version: str
    classes: dict[int, str]
    framework: str
    degraded_reason: str | None = None
