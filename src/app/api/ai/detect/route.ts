import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { analyzeAndStoreComplaintImage } from "@/lib/image-vision-service";

export const maxDuration = 60;

const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);

async function fallbackToVisionAnalysis(file: File) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return null;
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const result = await analyzeAndStoreComplaintImage(session, {
    buffer,
    originalFilename: file.name || "grievance.jpg",
    mimeType: file.type || "",
  });
  if (!result.ok) {
    return null;
  }
  const primary = result.detections[0] ?? null;
  return {
    success: true,
    ai_status: "gemini-vision-fallback",
    model_version: "gemini-vision",
    detections: result.detections.map((d, idx) => ({
      class_id: idx,
      class_name: d.category_key,
      display_name: d.issue_name,
      confidence: d.confidence,
      bounding_box: { x: 0, y: 0, width: 0, height: 0 },
      bbox_norm: { x1: 0, y1: 0, x2: 0, y2: 0 },
      category_id: d.mapped_category_id,
      department_id: d.mapped_department_id,
    })),
    suggested_category: primary?.category ?? null,
    suggested_category_id: primary?.mapped_category_id ?? null,
    suggested_department: primary?.mapped_department_name || primary?.department || null,
    suggested_department_id: primary?.mapped_department_id ?? null,
    top_confidence: primary?.confidence ?? null,
  };
}

/**
 * Proxies citizen grievance image uploads to the Samadhan Setu FastAPI YOLO service.
 * Always fails gracefully so citizens can submit complaints even if AI is offline.
 */
export async function POST(req: Request) {
  let uploadedFile: File | null = null;
  try {
    const form = await req.formData();
    const file = form.get("image");
    if (!(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: "Please provide an image file under the 'image' field." },
        { status: 400 }
      );
    }
    uploadedFile = file;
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
      const fallback = uploadedFile ? await fallbackToVisionAnalysis(uploadedFile).catch(() => null) : null;
      if (fallback) {
        return NextResponse.json(fallback, { status: 200 });
      }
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
    const fallback = uploadedFile ? await fallbackToVisionAnalysis(uploadedFile).catch(() => null) : null;
    if (fallback) {
      return NextResponse.json(fallback, { status: 200 });
    }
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
