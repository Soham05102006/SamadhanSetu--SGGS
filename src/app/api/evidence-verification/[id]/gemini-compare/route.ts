import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { canAccessGrievance, getSessionContext, isStaffRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { compareBeforeAfterWithGemini } from "@/lib/evidence-verification/gemini-comparison";
import { readEvidenceImage } from "@/lib/storage/image-storage";
import { GRIEVANCE_UPLOADS_BUCKET } from "@/lib/supabase";

export const dynamic = "force-dynamic";

export async function POST(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !isStaffRole(session.role)) {
    return NextResponse.json(
      { error: "Authorized staff or admin role required to run Gemini comparison." },
      { status: 403 }
    );
  }

  const { id } = await context.params;
  const verificationId = decodeURIComponent(id).trim().toUpperCase();
  const db = await getDb();

  const verRow = await db.get<{
    verification_id: string;
    grievance_id: string;
    evidence_id: string;
    original_attachment_id: string | null;
  }>(
    `SELECT verification_id, grievance_id, evidence_id, original_attachment_id
     FROM evidence_verifications WHERE verification_id = ?`,
    verificationId
  );

  if (!verRow) {
    return NextResponse.json({ error: "Verification record not found." }, { status: 404 });
  }

  const grievance = await db.get<{
    grievance_id: string;
    complaint_text: string | null;
    department_id: string;
    category_id: string;
    sensitive: number | boolean;
    citizen_user_id: string | null;
    assigned_to_user_id: string | null;
    category: string | null;
  }>(
    `SELECT g.grievance_id, g.complaint_text, g.department_id, g.category_id, g.sensitive,
            g.citizen_user_id, g.assigned_to_user_id, c.category
     FROM grievances g
     LEFT JOIN categories c ON c.category_id = g.category_id
     WHERE g.grievance_id = ?`,
    verRow.grievance_id
  );

  if (!grievance) {
    return NextResponse.json({ error: "Associated grievance not found." }, { status: 404 });
  }

  const allowed = canAccessGrievance(session, {
    department_id: grievance.department_id,
    category_id: grievance.category_id,
    sensitive: Boolean(grievance.sensitive),
    citizen_user_id: grievance.citizen_user_id,
    assigned_to_user_id: grievance.assigned_to_user_id,
  });
  if (!allowed) {
    return NextResponse.json({ error: "Not authorized for this department's evidence record." }, { status: 403 });
  }

  const origAtt = verRow.original_attachment_id
    ? await db.get<{ storage_path: string; mime_type: string }>(
        `SELECT storage_path, mime_type FROM attachments WHERE attachment_id = ?`,
        verRow.original_attachment_id
      )
    : await db.get<{ storage_path: string; mime_type: string }>(
        `SELECT storage_path, mime_type FROM attachments
         WHERE grievance_id = ? AND mime_type LIKE 'image/%'
         ORDER BY uploaded_at ASC LIMIT 1`,
        verRow.grievance_id
      );

  const compEv = await db.get<{ storage_path: string; mime_type: string }>(
    `SELECT storage_path, mime_type FROM staff_task_evidence WHERE evidence_id = ?`,
    verRow.evidence_id
  );

  if (!origAtt || !compEv) {
    return NextResponse.json(
      { error: "Both BEFORE (original complaint) and AFTER (completion evidence) images are required." },
      { status: 400 }
    );
  }

  const [beforeBuffer, afterBuffer] = await Promise.all([
    readEvidenceImage(origAtt.storage_path, GRIEVANCE_UPLOADS_BUCKET),
    readEvidenceImage(compEv.storage_path, GRIEVANCE_UPLOADS_BUCKET),
  ]);

  if (!beforeBuffer || !afterBuffer) {
    return NextResponse.json(
      { error: "Could not load stored BEFORE or AFTER image files for comparison." },
      { status: 404 }
    );
  }

  const geminiRes = await compareBeforeAfterWithGemini({
    beforeBuffer,
    beforeMime: origAtt.mime_type,
    afterBuffer,
    afterMime: compEv.mime_type,
    category: grievance?.category || undefined,
    description: grievance?.complaint_text || undefined,
  });

  if (!geminiRes.ok || !geminiRes.result) {
    return NextResponse.json(
      {
        ok: false,
        code: geminiRes.code || "API_ERROR",
        error: geminiRes.error || "Gemini comparison unavailable. Manual officer review remains required.",
      },
      { status: 502 }
    );
  }

  const r = geminiRes.result;
  const now = new Date().toISOString();
  const checkStatus =
    r.assessment === "likely_completed"
      ? "PASSED"
      : r.assessment === "possibly_incomplete"
        ? "WARNING"
        : "INFO";

  // Replace previous Gemini check for this verification_id (keeps history clean)
  await db.run(
    `DELETE FROM evidence_verification_checks WHERE verification_id = ? AND check_key = 'gemini_multimodal_comparison'`,
    verRow.verification_id
  );
  await db.run(
    `INSERT INTO evidence_verification_checks (
      check_id, verification_id, check_key, check_label, status, summary, details_json, created_at
    ) VALUES (?, ?, 'gemini_multimodal_comparison', 'Gemini AI Before & After Comparison', ?, ?, ?, ?)`,
    `CHK-${crypto.randomBytes(5).toString("hex").toUpperCase()}`,
    verRow.verification_id,
    checkStatus,
    r.comparison_summary,
    JSON.stringify(r),
    now
  );
  await db.run(
    `UPDATE evidence_verifications SET updated_at = ? WHERE verification_id = ?`,
    now,
    verRow.verification_id
  );

  return NextResponse.json({
    ok: true,
    verification_id: verRow.verification_id,
    gemini: r,
    note: "AI advisory assessment only. Official departmental officer approval is required.",
  });
}
