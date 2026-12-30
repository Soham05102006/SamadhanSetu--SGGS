from __future__ import annotations

import cv2
import numpy as np

from app.config import settings
from app.schemas import ImageQualityReport, VisualComparisonReport


def decode_image(raw_bytes: bytes) -> np.ndarray | None:
    if not raw_bytes:
        return None
    arr = np.frombuffer(raw_bytes, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    return img


def assess_image_quality(img: np.ndarray | None) -> ImageQualityReport:
    if img is None or img.size == 0:
        return ImageQualityReport(
            readable=False,
            issues=["Image could not be decoded or is empty."],
        )

    h, w = img.shape[:2]
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    blur_score = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    brightness = float(np.mean(gray))
    is_blurry = blur_score < settings.min_blur_variance
    is_low_res = min(w, h) < settings.min_resolution_px
    issues: list[str] = []
    if is_blurry:
        issues.append(f"Image appears blurry (sharpness {blur_score:.1f} < {settings.min_blur_variance:.1f}).")
    if is_low_res:
        issues.append(f"Low resolution ({w}x{h}px; recommended min {settings.min_resolution_px}px).")
    if brightness < 35.0:
        issues.append("Image is very dark; visual defect assessment may be unreliable.")
    elif brightness > 235.0:
        issues.append("Image is overexposed; visual defect assessment may be unreliable.")

    return ImageQualityReport(
        readable=True,
        width=w,
        height=h,
        blur_score=round(blur_score, 2),
        brightness_mean=round(brightness, 2),
        is_blurry=is_blurry,
        is_low_resolution=is_low_res,
        issues=issues,
    )


def compare_images_orb(
    before_img: np.ndarray | None,
    after_img: np.ndarray | None,
) -> VisualComparisonReport:
    """
    Supporting alignment & visual change analysis using ORB + RANSAC homography.
    IMPORTANT: Alignment is strictly supporting evidence — NOT proof of same location or repair success.
    """
    if before_img is None or after_img is None:
        return VisualComparisonReport(
            alignment_attempted=False,
            correspondence_reliable=False,
            note="One or both images could not be decoded for comparison.",
        )

    # Normalize working resolution for bounded CPU/memory usage
    def _resize(im: np.ndarray, max_dim: int = 800) -> np.ndarray:
        h, w = im.shape[:2]
        scale = min(1.0, max_dim / float(max(h, w)))
        if scale < 1.0:
            return cv2.resize(im, (int(w * scale), int(h * scale)), interpolation=cv2.INTER_AREA)
        return im

    b_small = _resize(before_img)
    a_small = _resize(after_img)
    b_gray = cv2.cvtColor(b_small, cv2.COLOR_BGR2GRAY)
    a_gray = cv2.cvtColor(a_small, cv2.COLOR_BGR2GRAY)

    # Histogram-based visual change score (0 = identical distribution, 1 = completely different)
    hist_b = cv2.calcHist([b_gray], [0], None, [32], [0, 256])
    hist_a = cv2.calcHist([a_gray], [0], None, [32], [0, 256])
    cv2.normalize(hist_b, hist_b)
    cv2.normalize(hist_a, hist_a)
    corr = float(cv2.compareHist(hist_b, hist_a, cv2.HISTCMP_CORREL))
    visual_change = round(max(0.0, min(1.0, (1.0 - corr) / 2.0)), 4)

    orb = cv2.ORB_create(nfeatures=600)
    kp1, des1 = orb.detectAndCompute(b_gray, None)
    kp2, des2 = orb.detectAndCompute(a_gray, None)

    if des1 is None or des2 is None or len(kp1) < 10 or len(kp2) < 10:
        return VisualComparisonReport(
            alignment_attempted=True,
            good_matches=0,
            inliers=0,
            inlier_ratio=0.0,
            correspondence_reliable=False,
            visual_change_score=visual_change,
            note="Insufficient visual keypoints for ORB alignment (surface change, angle, or blur). Correspondence is unreliable.",
        )

    bf = cv2.BFMatcher(cv2.NORM_HAMMING, crossCheck=False)
    knn = bf.knnMatch(des1, des2, k=2)
    good = [m for pair in knn if len(pair) == 2 for m, n in [pair] if m.distance < 0.75 * n.distance]

    inliers = 0
    inlier_ratio = 0.0
    if len(good) >= 8:
        src_pts = np.float32([kp1[m.queryIdx].pt for m in good]).reshape(-1, 1, 2)
        dst_pts = np.float32([kp2[m.trainIdx].pt for m in good]).reshape(-1, 1, 2)
        _, mask = cv2.findHomography(src_pts, dst_pts, cv2.RANSAC, 5.0)
        if mask is not None:
            inliers = int(mask.sum())
            inlier_ratio = round(inliers / float(len(good)), 4)

    reliable = len(good) >= 20 and inliers >= 12 and inlier_ratio >= 0.35
    note = (
        f"Supporting ORB/homography correspondence looks plausible ({inliers} inliers / {len(good)} good matches). "
        "Still not cryptographic proof of same site."
        if reliable
        else f"ORB correspondence unreliable ({inliers} inliers / {len(good)} good matches). "
        "Substantial surface repairs, viewing angle changes, or unrelated photos can lower matches."
    )

    return VisualComparisonReport(
        alignment_attempted=True,
        good_matches=len(good),
        inliers=inliers,
        inlier_ratio=inlier_ratio,
        correspondence_reliable=reliable,
        visual_change_score=visual_change,
        note=note,
    )
