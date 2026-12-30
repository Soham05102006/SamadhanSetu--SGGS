from __future__ import annotations

import numpy as np
import cv2
from fastapi.testclient import TestClient

from app.main import app


def _make_jpeg(seed: int, w: int = 320, h: int = 240) -> bytes:
    rng = np.random.default_rng(seed)
    img = rng.integers(0, 255, size=(h, w, 3), dtype=np.uint8)
    ok, buf = cv2.imencode(".jpg", img)
    assert ok
    return buf.tobytes()


def test_health_degraded_mode() -> None:
    client = TestClient(app)
    res = client.get("/ai/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["model_loaded"] is False
    assert data["inference_mode"] == "OPENCV_DEGRADED_MODE"


def test_verify_degraded_mode_returns_inconclusive() -> None:
    client = TestClient(app)
    before = _make_jpeg(1)
    after = _make_jpeg(2)
    res = client.post(
        "/ai/verify",
        data={"complaint_id": "GRV-TEST-01"},
        files={
            "before_image": ("before.jpg", before, "image/jpeg"),
            "after_image": ("after.jpg", after, "image/jpeg"),
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["model_loaded"] is False
    assert body["ai_recommendation"] == "inconclusive"
    assert body["human_review_required"] is True
    assert body["defect_summary"]["mode"] == "OPENCV_DEGRADED_MODE"


def test_verify_corrupted_image_returns_insufficient_evidence() -> None:
    client = TestClient(app)
    res = client.post(
        "/ai/verify",
        data={"complaint_id": "GRV-BAD-01"},
        files={
            "before_image": ("before.jpg", b"not-a-valid-image", "image/jpeg"),
            "after_image": ("after.jpg", _make_jpeg(3), "image/jpeg"),
        },
    )
    assert res.status_code == 200
    body = res.json()
    assert body["ai_recommendation"] == "insufficient_evidence"
    assert body["before_quality"]["readable"] is False
