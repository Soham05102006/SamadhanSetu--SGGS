import unittest
import cv2
import numpy as np
from fastapi.testclient import TestClient
from main import app


def make_sharp_road_water_png() -> bytes:
    img = np.full((320, 480, 3), 180, dtype=np.uint8)
    # Draw crisp high-contrast edges (road crack + pipeline + pole)
    cv2.rectangle(img, (20, 200), (460, 260), (40, 40, 40), -1)
    cv2.line(img, (50, 210), (430, 245), (255, 255, 255), 3)
    cv2.circle(img, (180, 140), 45, (20, 90, 210), 4)
    cv2.putText(img, "CIVIC DEFECT", (60, 90), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (10, 10, 10), 2)
    ok, buf = cv2.imencode(".png", img)
    assert ok
    return buf.tobytes()


class TestOpenCvVisionService(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def test_health(self):
        r = self.client.get("/health")
        self.assertEqual(r.status_code, 200)
        data = r.json()
        self.assertEqual(data["status"], "ok")
        self.assertIn("opencv_version", data)

    def test_sharp_image_and_blur_detection(self):
        sharp = make_sharp_road_water_png()
        r_sharp = self.client.post(
            "/api/vision/preprocess",
            files={"file": ("sharp.png", sharp, "image/png")},
        )
        self.assertEqual(r_sharp.status_code, 200)
        d_sharp = r_sharp.json()
        self.assertTrue(d_sharp["ok"])
        self.assertFalse(d_sharp["is_blurry"])
        self.assertGreater(d_sharp["blur_score"], 65.0)
        self.assertEqual(len(d_sharp["sha256_hash"]), 64)
        self.assertEqual(len(d_sharp["perceptual_hash"]), 16)

        # Heavily blurred version must trigger blur warning
        arr = cv2.imdecode(np.frombuffer(sharp, np.uint8), cv2.IMREAD_COLOR)
        blurred = cv2.GaussianBlur(arr, (31, 31), 12)
        ok, blur_buf = cv2.imencode(".jpg", blurred)
        self.assertTrue(ok)
        r_blur = self.client.post(
            "/api/vision/preprocess",
            files={"file": ("blur.jpg", blur_buf.tobytes(), "image/jpeg")},
        )
        self.assertEqual(r_blur.status_code, 200)
        d_blur = r_blur.json()
        self.assertTrue(d_blur["is_blurry"])
        self.assertLess(d_blur["blur_score"], 65.0)

    def test_invalid_magic_bytes_rejected(self):
        r = self.client.post(
            "/api/vision/preprocess",
            files={"file": ("fake.jpg", b"MZ\x90\x00not_a_real_jpeg", "image/jpeg")},
        )
        self.assertEqual(r.status_code, 400)
        self.assertFalse(r.json()["ok"])


if __name__ == "__main__":
    unittest.main()
