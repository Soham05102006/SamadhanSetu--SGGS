import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  analyzeAndStoreComplaintImage,
  consumeImageVisionRateLimit,
} from "@/lib/image-vision-service";

export const maxDuration = 60;

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json(
      { error: "Authentication required to analyze complaint images." },
      { status: 401 }
    );
  }

  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = await consumeImageVisionRateLimit(session, clientIp);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many image analysis requests. Please wait a few minutes before retrying." },
      { status: rl.backend === "fail-closed" ? 503 : 429 }
    );
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "Multipart form-data with 'file' or 'image' is required." },
      { status: 400 }
    );
  }

  const rawFile = form.get("file") ?? form.get("image");
  if (!(rawFile instanceof File)) {
    return NextResponse.json({ error: "Image file is required." }, { status: 400 });
  }

  const citizenHint = form.get("hint") ? String(form.get("hint")) : form.get("complaintText") ? String(form.get("complaintText")) : undefined;
  const buffer = Buffer.from(await rawFile.arrayBuffer());

  try {
    const result = await analyzeAndStoreComplaintImage(session, {
      buffer,
      originalFilename: rawFile.name || "upload.jpg",
      mimeType: rawFile.type || "",
      citizenHint,
    });

    if (!result.ok) {
      return NextResponse.json(
        {
          ok: false,
          error: result.error,
          qualityStatus: "qualityStatus" in result ? result.qualityStatus : undefined,
          warnings: "warnings" in result ? result.warnings : undefined,
        },
        { status: result.httpStatus }
      );
    }

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Image analysis failed unexpectedly.";
    console.error("[api/complaints/image/analyze] unhandled error:", err);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
