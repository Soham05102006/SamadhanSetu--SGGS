import { NextResponse } from "next/server";

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

/**
 * Proxies citizen grievance image uploads to the Samadhan Setu FastAPI YOLO service.
 * Always fails gracefully so citizens can submit complaints even if AI is offline.
 */
export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const file = form.get("image");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: "Please provide an image file under the 'image' field." },
        { status: 400 }
      );
    }
    if (file.type && !ALLOWED_TYPES.has(file.type.toLowerCase())) {
      return NextResponse.json(
        { success: false, error: `Unsupported image type: ${file.type}. Allowed: JPG, PNG, WebP.` },
        { status: 400 }
      );
    }
    if (file.size > MAX_BYTES) {
      return NextResponse.json(
        { success: false, error: "Image exceeds the 10 MB size limit." },
        { status: 413 }
      );
    }

    const baseUrl = (
      process.env.AI_VERIFICATION_URL?.trim() || "http://127.0.0.1:8001"
    ).replace(/\/+$/, "");
    const apiKey = process.env.AI_SERVICE_API_KEY?.trim() || "";
    const timeoutMs = Number(process.env.AI_VERIFICATION_TIMEOUT_MS || 15_000);

    const upstreamForm = new FormData();
    upstreamForm.set("image", file, file.name || "grievance.jpg");

    const res = await fetch(`${baseUrl}/ai/detect`, {
      method: "POST",
      headers: apiKey ? { "X-AI-Service-Key": apiKey } : undefined,
      body: upstreamForm,
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!res.ok) {
      return NextResponse.json(
        {
          success: false,
          ai_status: "unavailable",
          detections: [],
          suggested_category: null,
          suggested_department: null,
          error: `AI detection service returned HTTP ${res.status}. You can still submit manually.`,
        },
        { status: 200 }
      );
    }

    const data = await res.json();
    return NextResponse.json(data, { status: 200 });
  } catch (err) {
    return NextResponse.json(
      {
        success: false,
        ai_status: "offline",
        detections: [],
        suggested_category: null,
        suggested_department: null,
        error:
          err instanceof Error
            ? `AI detection service unavailable: ${err.message}. You can still submit manually.`
            : "AI detection service unavailable. You can still submit manually.",
      },
      { status: 200 }
    );
  }
}
