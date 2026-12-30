"""
Standalone YOLO fine-tuning & evaluation script for Samadhan Setu.
Do NOT run this on dummy test images — provide a real labeled YOLO dataset via --data data.yaml.
"""
from __future__ import annotations

import argparse
from pathlib import Path


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Train a lightweight YOLO model for civic defect detection.")
    parser.add_argument("--data", required=True, help="Path to YOLO dataset data.yaml")
    parser.add_argument("--model", default="yolo11n.pt", help="Base checkpoint (e.g., yolo26n.pt / yolo11n.pt / yolov8n.pt)")
    parser.add_argument("--epochs", type=int, default=50)
    parser.add_argument("--imgsz", type=int, default=640)
    parser.add_argument("--batch", type=int, default=16)
    parser.add_argument("--project", default="runs/samadhan-yolo")
    parser.add_argument("--name", default="civic-defects-v1")
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    data_path = Path(args.data)
    if not data_path.exists():
        raise FileNotFoundError(f"Dataset YAML not found: {data_path}")

    from ultralytics import YOLO  # type: ignore[import-not-found]

    model = YOLO(args.model)
    model.train(
        data=str(data_path),
        epochs=args.epochs,
        imgsz=args.imgsz,
        batch=args.batch,
        project=args.project,
        name=args.name,
        plots=True,
    )
    metrics = model.val()
    print("Validation metrics:", metrics)
    best_pt = Path(args.project) / args.name / "weights" / "best.pt"
    print(f"Best checkpoint saved to: {best_pt}")
    print("Copy best.pt into services/samadhan-ai/models/best.pt and restart the AI service.")


if __name__ == "__main__":
    main()
