"""
Class mapping between trained YOLO object detection classes and
actual Samadhan Setu categories/departments (from data/seed/categories.csv & departments.csv).
"""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class GrievanceMapping:
    yolo_class_name: str
    display_name: str
    category_id: str
    category_name: str
    subcategory: str
    department_id: str
    department_name: str
    default_priority: str


YOLO_CLASS_TO_GRIEVANCE: dict[str, GrievanceMapping] = {
    "longitudinal_crack": GrievanceMapping(
        yolo_class_name="longitudinal_crack",
        display_name="Longitudinal Road Crack",
        category_id="C001",
        category_name="Roads and Infrastructure",
        subcategory="Potholes / damaged roads",
        department_id="D001",
        department_name="Public Works Department",
        default_priority="HIGH",
    ),
    "alligator_crack": GrievanceMapping(
        yolo_class_name="alligator_crack",
        display_name="Alligator Road Crack",
        category_id="C001",
        category_name="Roads and Infrastructure",
        subcategory="Potholes / damaged roads",
        department_id="D001",
        department_name="Public Works Department",
        default_priority="HIGH",
    ),
    "pothole": GrievanceMapping(
        yolo_class_name="pothole",
        display_name="Pothole",
        category_id="C001",
        category_name="Roads and Infrastructure",
        subcategory="Potholes / damaged roads",
        department_id="D001",
        department_name="Public Works Department",
        default_priority="HIGH",
    ),
    "road_marking_damage": GrievanceMapping(
        yolo_class_name="road_marking_damage",
        display_name="Road Marking Damage",
        category_id="C001",
        category_name="Roads and Infrastructure",
        subcategory="Potholes / damaged roads",
        department_id="D001",
        department_name="Public Works Department",
        default_priority="MEDIUM",
    ),
    "garbage": GrievanceMapping(
        yolo_class_name="garbage",
        display_name="Garbage / Litter",
        category_id="C007",
        category_name="Sanitation and Waste",
        subcategory="Open dumping / litter",
        department_id="D003",
        department_name="Sanitation Department",
        default_priority="MEDIUM",
    ),
}

UNSUPPORTED_CATEGORIES: list[str] = [
    "Drainage Problems / Blocked Drain (C008)",
    "Waterlogging / Flooding (C027)",
    "Broken Streetlights (C009)",
    "Exposed Electrical Wiring (C010)",
    "Pipeline Leakage (C003)",
    "Damaged Public Infrastructure (benches, toilets, traffic signals, road signs, footpaths)",
]


def map_detection_class(raw_class_name: str) -> GrievanceMapping | None:
    key = raw_class_name.strip().lower()
    return YOLO_CLASS_TO_GRIEVANCE.get(key)


def suggest_best_category(detections: list[dict]) -> GrievanceMapping | None:
    """Choose the grievance mapping from the highest-confidence mapped detection."""
    best_mapping: GrievanceMapping | None = None
    best_conf = -1.0
    for det in detections:
        mapping = map_detection_class(str(det.get("class_name", "")))
        if mapping is None:
            continue
        conf = float(det.get("confidence", 0.0))
        if conf > best_conf:
            best_conf = conf
            best_mapping = mapping
    return best_mapping
