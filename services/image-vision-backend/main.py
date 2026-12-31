import base64
import hashlib
import os
import time
from typing import Optional

import cv2
import numpy as np
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.responses import JSONResponse

app = FastAPI(title="SamadhanSetu OpenCV Image Vision Service", version="1.0.0")

MAX_IMAGE_BYTES = int(os.getenv("MAX_IMAGE_BYTES", str(8 * 1024 * 1024)))
MIN_DIMENSION = int(os.getenv("MIN_IMAGE_DIMENSION", "64"))
MAX_DIMENSION = int(os.getenv("MAX_IMAGE_DIMENSION", "10000"))
BLUR_THRESHOLD = float(os.getenv("OPENCV_BLUR_THRESHOLD", "65.0"))
MAX_PREPROCESS_EDGE = int(os.getenv("OPENCV_MAX_EDGE", "1600"))

ALLOWED_EXTENSIONS = {".jpg", ".jpeg", ".jfif", ".png", ".webp"}
ALLOWED_MIMES = {"image/jpeg", "image/jpg", "image/png", "image/webp"}


def verify_magic_bytes(raw: bytes, mime_type: str) -> bool:
    if len(raw) < 12:
        return False
    m = (mime_type or "").lower().strip()
    if m in ("image/jpeg", "image/jpg"):
        return raw[0:3] == b"\xff\xd8\xff"
    if m == "image/png":
        return raw[0:4] == b"\x89PNG"
    if m == "image/webp":
        return raw[0:4] == b"RIFF" and raw[8:12] == b"WEBP"
    # Detect automatically if mime omitted
    return (
        raw[0:3] == b"\xff\xd8\xff"
        or raw[0:4] == b"\x89PNG"
        or (raw[0:4] == b"RIFF" and raw[8:12] == b"WEBP")
    )


def compute_phash(gray: np.ndarray) -> str:
    """Compute 64-bit perceptual hash (DCT-based pHash) using OpenCV."""
    resized = cv2.resize(gray, (32, 32), interpolation=cv2.INTER_AREA)
    dct = cv2.dct(np.float32(resized))
    dct_low = dct[:8, :8]
    # Exclude DC term [0, 0] for median robustness
    ac_vals = dct_low.flatten()[1:]
    med = float(np.median(ac_vals))
    bits = "".join("1" if float(v) > med else "0" for v in dct_low.flatten())
    return f"{int(bits, 2):016x}"


def compute_dhash(gray: np.ndarray) -> str:
    """Compute 64-bit difference hash (dHash) using OpenCV."""
    resized = cv2.resize(gray, (9, 8), interpolation=cv2.INTER_AREA)
    diff = resized[:, 1:] > resized[:, :-1]
    bits = "".join("1" if b else "0" for b in diff.flatten())
    return f"{int(bits, 2):016x}"


def preprocess_image_bytes(
    raw: bytes,
    filename: str = "upload.jpg",
    mime_type: str = "",
    blur_threshold: float = BLUR_THRESHOLD,
) -> dict:
    if not raw:
        raise HTTPException(status_code=400, detail="Empty image payload.")
    if len(raw) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=413,
            detail=f"Image exceeds maximum allowed size of {MAX_IMAGE_BYTES // (1024 * 1024)} MB.",
        )

    safe_name = os.path.basename(filename or "upload.jpg")
    _, ext = os.path.splitext(safe_name.lower())
    if ext and ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"Unsupported file extension '{ext}'.")
    if mime_type and mime_type.lower().strip() not in ALLOWED_MIMES:
        raise HTTPException(status_code=400, detail=f"Unsupported MIME type '{mime_type}'.")
    if not verify_magic_bytes(raw, mime_type):
        raise HTTPException(
            status_code=400,
            detail="Image magic bytes do not match a valid JPEG, PNG, or WEBP file.",
        )

    sha256_hash = hashlib.sha256(raw).hexdigest()
    arr = np.frombuffer(raw, dtype=np.uint8)
    img = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if img is None or img.size == 0:
        raise HTTPException(status_code=400, detail="Corrupted or unreadable image file.")

    height, width = img.shape[:2]
    if width < MIN_DIMENSION or height < MIN_DIMENSION:
        return {
            "ok": False,
            "quality_status": "LOW_RESOLUTION",
            "error": f"Image dimensions {width}x{height} are below minimum {MIN_DIMENSION}x{MIN_DIMENSION}.",
            "width": int(width),
            "height": int(height),
            "sha256_hash": sha256_hash,
            "perceptual_hash": "",
            "dhash": "",
            "blur_score": 0.0,
            "is_blurry": True,
            "warnings": ["Image resolution is too small for reliable infrastructure detection."],
        }
    if width > MAX_DIMENSION or height > MAX_DIMENSION:
        raise HTTPException(
            status_code=400,
            detail=f"Image dimensions {width}x{height} exceed maximum {MAX_DIMENSION}x{MAX_DIMENSION}.",
        )

    # Resize down to MAX_PREPROCESS_EDGE first to avoid OOM on multi-megapixel photos while preserving original dimensions
    processed = img
    scale = min(1.0, float(MAX_PREPROCESS_EDGE) / float(max(width, height)))
    if scale < 1.0:
        new_w = max(1, int(round(width * scale)))
        new_h = max(1, int(round(height * scale)))
        processed = cv2.resize(processed, (new_w, new_h), interpolation=cv2.INTER_AREA)

    gray = cv2.cvtColor(processed, cv2.COLOR_BGR2GRAY)
    blur_score = float(cv2.Laplacian(gray, cv2.CV_32F).var())
    mean_brightness = float(np.mean(gray))
    contrast_std = float(np.std(gray))
    is_blurry = blur_score < blur_threshold

    warnings: list[str] = []
    if is_blurry:
        warnings.append(
            f"Image appears blurry (Laplacian variance {blur_score:.1f} < {blur_threshold:.1f})."
        )
    if mean_brightness < 35.0:
        warnings.append("Image is very dark; streetlight/electrical hazards may need closer inspection.")
    elif mean_brightness > 235.0:
        warnings.append("Image is overexposed; contrast enhancement applied for analysis.")
    if contrast_std < 18.0:
        warnings.append("Low visual contrast detected; photo may lack clear foreground detail.")

    phash_hex = compute_phash(gray)
    dhash_hex = compute_dhash(gray)

    # Gentle CLAHE enhancement in LAB color space for Gemini Vision

    lab = cv2.cvtColor(processed, cv2.COLOR_BGR2LAB)
    l_ch, a_ch, b_ch = cv2.split(lab)
    clahe = cv2.createCLAHE(clipLimit=1.8, tileGridSize=(8, 8))
    l_enhanced = clahe.apply(l_ch)
    enhanced_bgr = cv2.cvtColor(cv2.merge((l_enhanced, a_ch, b_ch)), cv2.COLOR_LAB2BGR)

    ok_enc, enc_buf = cv2.imencode(".jpg", enhanced_bgr, [int(cv2.IMWRITE_JPEG_QUALITY), 88])
    if not ok_enc:
        raise HTTPException(status_code=500, detail="Failed to encode preprocessed image.")
    preprocessed_b64 = base64.b64encode(enc_buf.tobytes()).decode("ascii")

    return {
        "ok": True,
        "quality_status": "BLURRY" if is_blurry else "VALID",
        "width": int(width),
        "height": int(height),
        "preprocessed_width": int(enhanced_bgr.shape[1]),
        "preprocessed_height": int(enhanced_bgr.shape[0]),
        "sha256_hash": sha256_hash,
        "perceptual_hash": phash_hex,
        "dhash": dhash_hex,
        "blur_score": round(blur_score, 2),
        "is_blurry": bool(is_blurry),
        "mean_brightness": round(mean_brightness, 2),
        "contrast_std": round(contrast_std, 2),
        "warnings": warnings,
        "preprocessed_mime": "image/jpeg",
        "preprocessed_base64": preprocessed_b64,
        "opencv_version": cv2.__version__,
    }


@app.get("/health")
async def health():
    return {
        "status": "ok",
        "service": "samadhansetu-image-vision-backend",
        "opencv_version": cv2.__version__,
        "numpy_version": np.__version__,
        "blur_threshold": BLUR_THRESHOLD,
        "max_image_bytes": MAX_IMAGE_BYTES,
        "timestamp": time.time(),
    }


@app.post("/api/vision/preprocess")
async def preprocess_endpoint(
    file: UploadFile = File(...),
    blur_threshold: Optional[float] = Form(default=None),
):
    raw = await file.read()
    threshold = blur_threshold if (blur_threshold is not None and blur_threshold > 0) else BLUR_THRESHOLD
    try:
        result = preprocess_image_bytes(
            raw=raw,
            filename=file.filename or "upload.jpg",
            mime_type=file.content_type or "",
            blur_threshold=threshold,
        )
        return JSONResponse(status_code=200, content=result)
    except HTTPException as exc:
        return JSONResponse(
            status_code=exc.status_code,
            content={"ok": False, "quality_status": "REJECTED", "error": exc.detail},
        )
