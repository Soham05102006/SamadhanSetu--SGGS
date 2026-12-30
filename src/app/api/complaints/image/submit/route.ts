import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { validateComplaintServiceArea } from "@/lib/city-service";
import { getDb } from "@/lib/db";
import { PolicyAnswerValidationError, PolicyVersionConflictError } from "@/lib/grievance-service";
import {
  analyzeAndStoreComplaintImage,
  consumeImageVisionRateLimit,
  submitImageDetectedComplaint,
} from "@/lib/image-vision-service";

export const maxDuration = 60;

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json(
      { error: "Please sign in before submitting an AI image complaint." },
      { status: 401 }
    );
  }

  const clientIp = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const rl = await consumeImageVisionRateLimit(session, clientIp);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many submissions in a short window. Please wait a few minutes." },
      { status: rl.backend === "fail-closed" ? 503 : 429 }
    );
  }

  const db = await getDb();
  const userStatus = (await db
    .prepare("SELECT account_status FROM users WHERE user_id = ?")
    .get(session.userId)) as { account_status?: string } | undefined;
  if (userStatus?.account_status === "Suspended" || userStatus?.account_status === "Disabled") {
    return NextResponse.json(
      { error: `Account is ${userStatus.account_status.toLowerCase()} and cannot submit complaints.` },
      { status: 403 }
    );
  }

  const contentType = req.headers.get("content-type") ?? "";
  let imageIds: string[] = [];
  let complaintText = "";
  let language = "en";
  let taluka = "";
  let locality = "";
  let citizenName: string | undefined;
  let citizenContact: string | undefined;
  let lat: number | null = null;
  let lng: number | null = null;
  let resolvedAddress: string | null = null;
  let wardName: string | null = null;
  let locationMethod: string | null = null;
  let locationSelectedAt: string | null = null;
  let clientPolicyVersionId: string | null = null;
  let clientSubmissionId: string | null = null;
  let answersJson: Record<string, unknown> = {};
  let confirmed = false;

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    const rawIds = form.get("imageIds");
    if (typeof rawIds === "string" && rawIds.trim()) {
      try {
        const parsed = JSON.parse(rawIds);
        if (Array.isArray(parsed)) imageIds = parsed.map(String);
      } catch {
        imageIds = rawIds.split(",").map((s) => s.trim()).filter(Boolean);
      }
    }
    const singleId = form.get("imageId");
    if (typeof singleId === "string" && singleId.trim()) {
      imageIds.push(singleId.trim());
    }
    complaintText = String(form.get("complaintText") ?? "");
    language = String(form.get("language") ?? "en");
    taluka = String(form.get("taluka") ?? "");
    locality = String(form.get("locality") ?? "");
    citizenName = form.get("citizenName") ? String(form.get("citizenName")) : undefined;
    citizenContact = form.get("citizenContact") ? String(form.get("citizenContact")) : undefined;
    const latRaw = form.get("lat");
    const lngRaw = form.get("lng");
    lat = latRaw !== null && latRaw !== "" ? Number(latRaw) : null;
    lng = lngRaw !== null && lngRaw !== "" ? Number(lngRaw) : null;
    resolvedAddress = form.get("resolvedAddress") ? String(form.get("resolvedAddress")) : null;
    wardName = form.get("wardName") ? String(form.get("wardName")) : null;
    locationMethod = form.get("locationMethod") ? String(form.get("locationMethod")) : null;
    locationSelectedAt = form.get("locationSelectedAt") ? String(form.get("locationSelectedAt")) : null;
    clientPolicyVersionId = form.get("policyVersionId") ? String(form.get("policyVersionId")) : null;
    clientSubmissionId = form.get("clientSubmissionId") ? String(form.get("clientSubmissionId")) : null;
    confirmed = String(form.get("confirmed") ?? "true") === "true";

    const uploaded = [...form.getAll("file"), ...form.getAll("files"), ...form.getAll("images")].filter(
      (v): v is File => v instanceof File
    );
    for (const f of uploaded.slice(0, 5)) {
      const analyzed = await analyzeAndStoreComplaintImage(session, {
        buffer: Buffer.from(await f.arrayBuffer()),
        originalFilename: f.name || "upload.jpg",
        mimeType: f.type || "",
        citizenHint: complaintText,
      });
      if (!analyzed.ok) {
        return NextResponse.json({ error: analyzed.error }, { status: analyzed.httpStatus });
      }
      imageIds.push(analyzed.image.imageId);
    }
  } else {
    let body: Record<string, unknown>;
    try {
      body = (await req.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }
    if (Array.isArray(body.imageIds)) {
      imageIds = body.imageIds.map(String);
    } else if (typeof body.imageId === "string") {
      imageIds = [body.imageId];
    }
    complaintText = String(body.complaintText ?? "");
    language = String(body.language ?? "en");
    taluka = String(body.taluka ?? "");
    locality = String(body.locality ?? "");
    citizenName = body.citizenName ? String(body.citizenName) : undefined;
    citizenContact = body.citizenContact ? String(body.citizenContact) : undefined;
    lat = typeof body.lat === "number" ? body.lat : null;
    lng = typeof body.lng === "number" ? body.lng : null;
    resolvedAddress = typeof body.resolvedAddress === "string" ? body.resolvedAddress : null;
    wardName = typeof body.wardName === "string" ? body.wardName : null;
    locationMethod = typeof body.locationMethod === "string" ? body.locationMethod : null;
    locationSelectedAt = typeof body.locationSelectedAt === "string" ? body.locationSelectedAt : null;
    clientPolicyVersionId = typeof body.policyVersionId === "string" ? body.policyVersionId : null;
    clientSubmissionId = typeof body.clientSubmissionId === "string" ? body.clientSubmissionId : null;
    if (body.answersJson && typeof body.answersJson === "object" && !Array.isArray(body.answersJson)) {
      answersJson = body.answersJson as Record<string, unknown>;
    }
    confirmed = body.confirmed !== false;
  }

  const areaCheck = await validateComplaintServiceArea({
    cityOrTaluka: taluka || "Nanded",
    locality,
    lat,
    lng,
  });
  if (!areaCheck.ok) {
    return NextResponse.json({ error: areaCheck.error }, { status: 400 });
  }

  try {
    const result = await submitImageDetectedComplaint(session, {
      imageIds,
      complaintText,
      language,
      taluka: areaCheck.normalizedTaluka,
      locality,
      citizenName,
      citizenContact,
      latitude: lat,
      longitude: lng,
      resolvedAddress,
      wardName,
      locationMethod,
      locationSelectedAt,
      clientPolicyVersionId,
      answersJson,
      clientSubmissionId,
      confirmed,
    });

    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.httpStatus });
    }
    return NextResponse.json(result, { status: result.httpStatus });
  } catch (err) {
    if (err instanceof PolicyVersionConflictError || err instanceof PolicyAnswerValidationError) {
      return NextResponse.json({ error: err.message, code: err.code }, { status: 409 });
    }
    throw err;
  }
}
