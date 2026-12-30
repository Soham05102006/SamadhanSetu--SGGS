import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { canAccessGrievance, getEffectiveDeptScope } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { downloadStorageObject, GRIEVANCE_UPLOADS_BUCKET } from "@/lib/supabase";
import { invalidateAllOperationalCaches } from "@/lib/server-cache";
import type { SessionContext } from "@/lib/types";
import { detectDuplicates, type ComparisonCandidate } from "./duplicate-detection";
import { computePerceptualHash, computeSha256 } from "./image-hash";
import { verifyEvidenceLocation } from "./location-verification";
import { extractEvidenceMetadata } from "./metadata-check";
import { compareBeforeAfterImages } from "./visual-comparison";
import { callYoloVerificationService } from "./yolo-client";
import { readEvidenceImage } from "@/lib/storage/image-storage";
import type {
  CheckStatus,
  OfficerDecisionType,
  VerificationCheckRecord,
  VerificationReportView,
  VerificationStatus,
} from "./verification-types";

async function loadStoredFileBuffer(storagePath: string | null | undefined): Promise<Buffer | null> {
  return readEvidenceImage(storagePath, GRIEVANCE_UPLOADS_BUCKET);
}

function parseJsonSafe<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function runEvidenceVerification(params: {
  grievanceId: string;
  taskId: string;
  evidenceId: string;
  preloadedBuffer?: Buffer | null;
}): Promise<{ ok: boolean; verification?: VerificationReportView; error?: string }> {
  const db = await getDb();
  const now = new Date().toISOString();

  const evRow = await db.get<{
    evidence_id: string;
    task_id: string;
    grievance_id: string;
    mime_type: string | null;
    storage_path: string | null;
    size_bytes: number;
    submitted_lat: number | null;
    submitted_lng: number | null;
    submitted_accuracy_m: number | null;
    created_at: string;
  }>(
    `SELECT evidence_id, task_id, grievance_id, mime_type, storage_path, size_bytes,
            submitted_lat, submitted_lng, submitted_accuracy_m, created_at
     FROM staff_task_evidence WHERE evidence_id = ?`,
    params.evidenceId
  );

  if (!evRow) {
    return { ok: false, error: "Evidence record not found." };
  }

  const grievance = await db.get<{
    grievance_id: string;
    latitude: number | null;
    longitude: number | null;
    submission_date: string | null;
    created_at: string | null;
  }>(
    `SELECT grievance_id, latitude, longitude, submission_date, created_at
     FROM grievances WHERE grievance_id = ?`,
    evRow.grievance_id
  );

  const origAttachment = await db.get<{
    attachment_id: string;
    storage_path: string;
    mime_type: string;
  }>(
    `SELECT attachment_id, storage_path, mime_type
     FROM attachments
     WHERE grievance_id = ? AND mime_type LIKE 'image/%'
     ORDER BY uploaded_at ASC LIMIT 1`,
    evRow.grievance_id
  );

  const completionBuffer =
    params.preloadedBuffer ?? (await loadStoredFileBuffer(evRow.storage_path));
  const originalBuffer = origAttachment
    ? await loadStoredFileBuffer(origAttachment.storage_path)
    : null;

  const warnings: string[] = [];
  const checksToSave: Array<{
    key: string;
    label: string;
    status: CheckStatus;
    summary: string;
    details: Record<string, unknown>;
  }> = [];

  // 1. Metadata + SHA-256 + Perceptual Hash
  const metadata = completionBuffer
    ? extractEvidenceMetadata(completionBuffer, {
        mimeType: evRow.mime_type,
        uploadTimestamp: evRow.created_at || now,
        complaintSubmittedAt: grievance?.created_at || grievance?.submission_date || null,
      })
    : null;

  const compPhashRes = completionBuffer
    ? await computePerceptualHash(completionBuffer)
    : { phash: null, method: "UNAVAILABLE" as const };

  if (metadata) {
    await db.run(
      `UPDATE staff_task_evidence SET sha256_hash = ?, phash = ? WHERE evidence_id = ?`,
      metadata.sha256,
      compPhashRes.phash,
      evRow.evidence_id
    );
    warnings.push(...metadata.timestampWarnings);
    checksToSave.push({
      key: "EXIF_METADATA",
      label: "Metadata & Format Validation",
      status: metadata.timestampWarnings.length > 0 ? "WARNING" : metadata.hasExifGps || metadata.hasExifTimestamp ? "PASSED" : "UNAVAILABLE",
      summary:
        metadata.timestampWarnings.length > 0
          ? metadata.timestampWarnings.join(" ")
          : metadata.hasExifTimestamp || metadata.hasExifGps
            ? `Format ${metadata.format}, ${metadata.width ?? "?"}x${metadata.height ?? "?"}px, EXIF metadata available.`
            : `Format ${metadata.format}, ${metadata.width ?? "?"}x${metadata.height ?? "?"}px. Embedded EXIF GPS/timestamp unavailable.`,
      details: metadata as unknown as Record<string, unknown>,
    });
  } else {
    warnings.push("Completion image file could not be loaded for automated analysis.");
    checksToSave.push({
      key: "EXIF_METADATA",
      label: "Metadata & Format Validation",
      status: "UNAVAILABLE",
      summary: "No image file available to inspect.",
      details: {},
    });
  }

  // 2. Duplicate Detection (Citizen original + same task + cross-grievance)
  const candidates: ComparisonCandidate[] = [];
  if (originalBuffer && origAttachment) {
    const origPhash = await computePerceptualHash(originalBuffer);
    candidates.push({
      sourceType: "CITIZEN_ORIGINAL",
      sourceId: origAttachment.attachment_id,
      grievanceId: evRow.grievance_id,
      sha256: computeSha256(originalBuffer),
      phash: origPhash.phash,
    });
  }

  const otherEvidence = await db.all<{
    evidence_id: string;
    task_id: string;
    grievance_id: string;
    sha256_hash: string | null;
    phash: string | null;
  }>(
    `SELECT evidence_id, task_id, grievance_id, sha256_hash, phash
     FROM staff_task_evidence
     WHERE evidence_id <> ? AND (sha256_hash IS NOT NULL OR phash IS NOT NULL)
     ORDER BY created_at DESC LIMIT 200`,
    evRow.evidence_id
  );
  for (const row of otherEvidence) {
    candidates.push({
      sourceType: row.task_id === evRow.task_id ? "SAME_TASK" : "OTHER_GRIEVANCE",
      sourceId: row.evidence_id,
      grievanceId: row.grievance_id,
      sha256: row.sha256_hash,
      phash: row.phash,
    });
  }

  const duplicate = metadata
    ? detectDuplicates({
        targetSha256: metadata.sha256,
        targetPhash: compPhashRes.phash,
        candidates,
      })
    : {
        status: "NO_DUPLICATE" as const,
        exactMatchCount: 0,
        similarMatchCount: 0,
        highestSimilarityPct: 0,
        matches: [],
        summary: "Duplicate check skipped because no image file was available.",
        warnings: [],
      };

  warnings.push(...duplicate.warnings);
  checksToSave.push({
    key: "DUPLICATE_CHECK",
    label: "Exact & Perceptual Duplicate Detection",
    status:
      duplicate.status === "EXACT_DUPLICATE"
        ? "SUSPICIOUS"
        : duplicate.status === "POSSIBLE_DUPLICATE"
          ? "WARNING"
          : metadata
            ? "PASSED"
            : "UNAVAILABLE",
    summary: duplicate.summary,
    details: duplicate as unknown as Record<string, unknown>,
  });

  // 3. Location Verification (Haversine)
  const location = verifyEvidenceLocation({
    citizenLat: grievance?.latitude ?? null,
    citizenLng: grievance?.longitude ?? null,
    submittedLat: evRow.submitted_lat ?? null,
    submittedLng: evRow.submitted_lng ?? null,
    submittedAccuracyM: evRow.submitted_accuracy_m ?? null,
    exifLat: metadata?.exifLat ?? null,
    exifLng: metadata?.exifLng ?? null,
  });
  warnings.push(...location.warnings);
  checksToSave.push({
    key: "GPS_LOCATION",
    label: "GPS & Location Consistency",
    status:
      location.status === "MISMATCH"
        ? "WARNING"
        : location.status === "CONSISTENT"
          ? "PASSED"
          : "UNAVAILABLE",
    summary: location.summary,
    details: location as unknown as Record<string, unknown>,
  });

  // 4. Before / After Visual Comparison
  const origMeta = originalBuffer
    ? extractEvidenceMetadata(originalBuffer, {
        mimeType: origAttachment?.mime_type,
        uploadTimestamp: grievance?.created_at || now,
      })
    : null;
  const visualComparison = await compareBeforeAfterImages({
    originalBuffer,
    completionBuffer,
    originalWidth: origMeta?.width ?? null,
    originalHeight: origMeta?.height ?? null,
    completionWidth: metadata?.width ?? null,
    completionHeight: metadata?.height ?? null,
  });
  checksToSave.push({
    key: "VISUAL_COMPARISON",
    label: "Before / After Visual Comparison",
    status:
      visualComparison.exactDuplicate
        ? "SUSPICIOUS"
        : visualComparison.assessment === "VERY_SIMILAR_POSSIBLE_DUPLICATE"
          ? "WARNING"
          : visualComparison.assessment === "UNAVAILABLE"
            ? "UNAVAILABLE"
            : "INFO",
    summary: visualComparison.summary,
    details: visualComparison as unknown as Record<string, unknown>,
  });

  // 5. Optional YOLO FastAPI Microservice (never blocks or auto-approves!)
  const yoloResult =
    originalBuffer && completionBuffer
      ? await callYoloVerificationService({
          complaintId: evRow.grievance_id,
          beforeBuffer: originalBuffer,
          afterBuffer: completionBuffer,
          beforeMime: origAttachment?.mime_type || "image/jpeg",
          afterMime: evRow.mime_type || "image/jpeg",
        })
      : { available: false as const, reason: "Original or completion photograph unavailable for YOLO comparison." };

  if (yoloResult.available) {
    checksToSave.push({
      key: "YOLO_BEFORE_AFTER",
      label: "YOLO Defect & OpenCV Verification",
      status: !yoloResult.model_loaded
        ? "UNAVAILABLE"
        : yoloResult.ai_recommendation === "possibly_incomplete"
          ? "WARNING"
          : yoloResult.ai_recommendation === "likely_completed"
            ? "PASSED"
            : "INFO",
      summary: yoloResult.officer_summary,
      details: yoloResult as unknown as Record<string, unknown>,
    });
  } else {
    checksToSave.push({
      key: "YOLO_BEFORE_AFTER",
      label: "YOLO Defect & OpenCV Verification",
      status: "UNAVAILABLE",
      summary: yoloResult.reason,
      details: yoloResult as unknown as Record<string, unknown>,
    });
  }

  // Determine overall status (NEVER auto-approves!)
  let finalStatus: VerificationStatus = "VERIFIED_FOR_REVIEW";
  if (duplicate.status === "EXACT_DUPLICATE") {
    finalStatus = "SUSPICIOUS";
  } else if (
    duplicate.status === "POSSIBLE_DUPLICATE" ||
    location.status === "MISMATCH" ||
    (metadata && metadata.timestampWarnings.length > 0)
  ) {
    finalStatus = "REVIEW_REQUIRED";
  } else if (!metadata || location.status === "UNAVAILABLE") {
    finalStatus = "REVIEW_REQUIRED";
  }

  const versionRow = await db.get<{ max_v: number | null }>(
    `SELECT MAX(version_number) AS max_v FROM evidence_verifications WHERE evidence_id = ?`,
    evRow.evidence_id
  );
  const versionNumber = (versionRow?.max_v ?? 0) + 1;
  const verificationId = `EVR-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;

  const reportLines = [
    `IMAGE DUPLICATE CHECK: ${duplicate.status}`,
    `LOCATION CONSISTENCY: ${location.status}`,
    `TIMESTAMP VALIDATION: ${metadata ? (metadata.timestampWarnings.length > 0 ? "Warning" : metadata.hasExifTimestamp ? "Available" : "Unavailable") : "Unavailable"}`,
    `VISUAL REPAIR ASSESSMENT: ${visualComparison.assessment}`,
    `DUPLICATE WARNINGS: ${duplicate.warnings.length > 0 ? duplicate.warnings.length : "None detected"}`,
    `FINAL STATUS: ${finalStatus} (human officer approval required)`,
  ];
  const reportText = reportLines.join("\n");
  const confidenceNote =
    "Automated checks are assistive signals only (not cryptographic proof of fraud or repair). Browser GPS and EXIF metadata can be modified or stripped. Final approval requires an authorized Departmental Officer.";

  await db.run(
    `INSERT INTO evidence_verifications (
       verification_id, grievance_id, task_id, evidence_id, original_attachment_id,
       version_number, verification_status, duplicate_result, location_result,
       metadata_result, visual_comparison_result, warning_count,
       warning_details_json, verification_details_json, report_text, confidence_note,
       created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    verificationId,
    evRow.grievance_id,
    evRow.task_id,
    evRow.evidence_id,
    origAttachment?.attachment_id ?? null,
    versionNumber,
    finalStatus,
    duplicate.status,
    location.status,
    metadata ? (metadata.hasExifTimestamp || metadata.hasExifGps ? "AVAILABLE" : "PARTIAL_OR_MISSING") : "UNAVAILABLE",
    visualComparison.assessment,
    warnings.length,
    JSON.stringify(warnings),
    JSON.stringify({ duplicate, location, metadata, visualComparison, yoloResult, disclaimer: confidenceNote }),
    reportText,
    confidenceNote,
    now,
    now
  );

  for (const ch of checksToSave) {
    await db.run(
      `INSERT INTO evidence_verification_checks (
         check_id, verification_id, check_key, check_label, status, summary, details_json, created_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      `CHK-${crypto.randomBytes(5).toString("hex").toUpperCase()}`,
      verificationId,
      ch.key,
      ch.label,
      ch.status,
      ch.summary,
      JSON.stringify(ch.details),
      now
    );
  }

  await db.run(
    `INSERT INTO audit_events (
       event_id, grievance_id, actor_type, actor_role, actor_name, action, explanation, created_at
     ) VALUES (?, ?, 'SYSTEM', 'SYSTEM', 'E4 Evidence Verifier', 'EVIDENCE_VERIFIED', ?, ?)`,
    `AUD-${crypto.randomBytes(5).toString("hex").toUpperCase()}`,
    evRow.grievance_id,
    `Automated verification ${verificationId} (v${versionNumber}) completed for ${evRow.evidence_id}: status=${finalStatus}, duplicate=${duplicate.status}, location=${location.status}, warnings=${warnings.length}.`,
    now
  );

  invalidateAllOperationalCaches();
  const detail = await loadVerificationReportById(verificationId);
  return { ok: true, verification: detail ?? undefined };
}

export async function loadVerificationReportById(
  verificationId: string
): Promise<VerificationReportView | null> {
  const db = await getDb();
  const row = await db.get<Record<string, unknown>>(
    `SELECT * FROM evidence_verifications WHERE verification_id = ?`,
    verificationId
  );
  if (!row) return null;

  const checkRows = await db.all<Record<string, unknown>>(
    `SELECT * FROM evidence_verification_checks WHERE verification_id = ? ORDER BY check_key ASC`,
    verificationId
  );
  const reviewRows = await db.all<Record<string, unknown>>(
    `SELECT * FROM evidence_review_history WHERE verification_id = ? ORDER BY created_at DESC`,
    verificationId
  );

  return {
    verification_id: String(row.verification_id),
    grievance_id: String(row.grievance_id),
    task_id: String(row.task_id),
    evidence_id: String(row.evidence_id),
    original_attachment_id: row.original_attachment_id ? String(row.original_attachment_id) : null,
    version_number: Number(row.version_number ?? 1),
    verification_status: String(row.verification_status) as VerificationStatus,
    duplicate_result: row.duplicate_result ? String(row.duplicate_result) : null,
    location_result: row.location_result ? String(row.location_result) : null,
    metadata_result: row.metadata_result ? String(row.metadata_result) : null,
    visual_comparison_result: row.visual_comparison_result ? String(row.visual_comparison_result) : null,
    warning_count: Number(row.warning_count ?? 0),
    warnings: parseJsonSafe<string[]>(row.warning_details_json, []),
    details: parseJsonSafe(row.verification_details_json, {}),
    report_text: String(row.report_text ?? ""),
    confidence_note: String(row.confidence_note ?? ""),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
    checks: checkRows.map((c) => ({
      check_id: String(c.check_id),
      verification_id: String(c.verification_id),
      check_key: String(c.check_key),
      check_label: String(c.check_label),
      status: String(c.status) as CheckStatus,
      summary: String(c.summary),
      details: parseJsonSafe<Record<string, unknown>>(c.details_json, {}),
      created_at: String(c.created_at),
    })),
    reviews: reviewRows.map((r) => ({
      review_id: String(r.review_id),
      decision: String(r.decision) as OfficerDecisionType,
      reason_code: r.reason_code ? String(r.reason_code) : null,
      reason_text: String(r.reason_text ?? ""),
      reviewer_user_id: String(r.reviewer_user_id),
      reviewer_name: String(r.reviewer_name),
      reviewer_role: String(r.reviewer_role),
      created_at: String(r.created_at),
    })),
  };
}

export async function listOfficerVerificationQueue(
  session: SessionContext,
  statusFilter = "ALL"
) {
  if (
    !session.isAuthenticated ||
    (session.role !== "ADMIN" && session.role !== "DEPT_OFFICER" && session.role !== "CATEGORY_OFFICER")
  ) {
    return { ok: false as const, httpStatus: 403 as const, error: "Forbidden: authorized officer role required." };
  }

  const db = await getDb();
  const rows = await db.all<Record<string, unknown>>(
    `SELECT v.*, t.department_id, t.assigned_user_id, t.title AS task_title,
            g.category, g.category_id, g.sensitive, g.citizen_user_id,
            d.department_name,
            u.full_name AS field_worker_name,
            e.file_name, e.mime_type, e.size_bytes, e.created_at AS evidence_created_at
     FROM evidence_verifications v
     LEFT JOIN staff_tasks t ON t.task_id = v.task_id
     LEFT JOIN grievances g ON g.grievance_id = v.grievance_id
     LEFT JOIN departments d ON d.department_id = t.department_id
     LEFT JOIN users u ON u.user_id = t.assigned_user_id
     LEFT JOIN staff_task_evidence e ON e.evidence_id = v.evidence_id
     ORDER BY v.created_at DESC
     LIMIT 100`
  );

  const deptScope = getEffectiveDeptScope(session);
  const filtered = rows.filter((r) => {
    if (statusFilter !== "ALL" && String(r.verification_status) !== statusFilter) return false;
    if (session.role === "ADMIN") return true;
    if (session.role === "DEPT_OFFICER") {
      return deptScope.length === 0 || deptScope.includes(String(r.department_id || ""));
    }
    return canAccessGrievance(session, {
      department_id: String(r.department_id || ""),
      category_id: String(r.category_id || ""),
      sensitive: Boolean(r.sensitive),
      citizen_user_id: r.citizen_user_id ? String(r.citizen_user_id) : null,
    });
  });

  return {
    ok: true as const,
    items: filtered.map((r) => ({
      verification_id: String(r.verification_id),
      grievance_id: String(r.grievance_id),
      task_id: String(r.task_id),
      evidence_id: String(r.evidence_id),
      original_attachment_id: r.original_attachment_id ? String(r.original_attachment_id) : null,
      version_number: Number(r.version_number ?? 1),
      verification_status: String(r.verification_status),
      duplicate_result: r.duplicate_result ? String(r.duplicate_result) : null,
      location_result: r.location_result ? String(r.location_result) : null,
      visual_comparison_result: r.visual_comparison_result ? String(r.visual_comparison_result) : null,
      warning_count: Number(r.warning_count ?? 0),
      category: String(r.category || "General"),
      department_name: String(r.department_name || r.department_id || "Department"),
      field_worker_name: String(r.field_worker_name || r.assigned_user_id || "Field Staff"),
      evidence_created_at: String(r.evidence_created_at || r.created_at),
      created_at: String(r.created_at),
    })),
  };
}

export async function submitOfficerEvidenceDecision(params: {
  session: SessionContext;
  verificationId: string;
  decision: OfficerDecisionType;
  reasonCode?: string;
  reasonText?: string;
}) {
  const { session, verificationId, decision } = params;
  if (!session.isAuthenticated || !session.userId) {
    return { ok: false as const, httpStatus: 401 as const, error: "Authentication required." };
  }
  // Explicitly block field staff / citizens from self-approving evidence
  if (session.role !== "ADMIN" && session.role !== "DEPT_OFFICER" && session.role !== "CATEGORY_OFFICER") {
    return {
      ok: false as const,
      httpStatus: 403 as const,
      error: "Forbidden: field staff and citizens cannot approve or reject verification evidence.",
    };
  }

  const db = await getDb();
  const verif = await db.get<{
    verification_id: string;
    grievance_id: string;
    task_id: string;
    evidence_id: string;
    department_id: string | null;
    submitted_by_user_id: string | null;
  }>(
    `SELECT v.verification_id, v.grievance_id, v.task_id, v.evidence_id,
            t.department_id, e.submitted_by_user_id
     FROM evidence_verifications v
     LEFT JOIN staff_tasks t ON t.task_id = v.task_id
     LEFT JOIN staff_task_evidence e ON e.evidence_id = v.evidence_id
     WHERE v.verification_id = ?`,
    verificationId
  );

  if (!verif) {
    return { ok: false as const, httpStatus: 404 as const, error: "Verification record not found." };
  }

  if (verif.submitted_by_user_id && verif.submitted_by_user_id === session.userId) {
    return {
      ok: false as const,
      httpStatus: 403 as const,
      error: "Forbidden: you cannot review evidence that you submitted.",
    };
  }

  if (session.role === "DEPT_OFFICER") {
    const scope = getEffectiveDeptScope(session);
    if (scope.length > 0 && verif.department_id && !scope.includes(verif.department_id)) {
      return { ok: false as const, httpStatus: 403 as const, error: "Forbidden: outside your department scope." };
    }
  }

  const reason = (params.reasonText || "").trim();
  if ((decision === "REJECTED" || decision === "SENT_BACK") && !reason && !params.reasonCode) {
    return { ok: false as const, httpStatus: 400 as const, error: "A reason is required when rejecting or returning evidence." };
  }

  const now = new Date().toISOString();
  const nextStatus: VerificationStatus =
    decision === "APPROVED"
      ? "APPROVED"
      : decision === "REJECTED"
        ? "REJECTED"
        : "ADDITIONAL_EVIDENCE_REQUIRED";

  const reviewId = `REV-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
  await db.run(
    `INSERT INTO evidence_review_history (
       review_id, verification_id, grievance_id, task_id, evidence_id,
       decision, reason_code, reason_text, reviewer_user_id, reviewer_name, reviewer_role, created_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    reviewId,
    verif.verification_id,
    verif.grievance_id,
    verif.task_id,
    verif.evidence_id,
    decision,
    params.reasonCode ?? null,
    reason,
    session.userId,
    session.actorName,
    session.role,
    now
  );

  await db.run(
    `UPDATE evidence_verifications SET verification_status = ?, updated_at = ? WHERE verification_id = ?`,
    nextStatus,
    now,
    verif.verification_id
  );

  await db.run(
    `UPDATE staff_task_evidence SET review_status = ?, reviewer_comment = ? WHERE evidence_id = ?`,
    decision === "APPROVED" ? "APPROVED" : "RETURNED",
    reason || params.reasonCode || decision,
    verif.evidence_id
  );

  await db.run(
    `INSERT INTO audit_events (
       event_id, grievance_id, actor_type, actor_role, actor_name, action, explanation, created_at
     ) VALUES (?, ?, 'STAFF', ?, ?, 'EVIDENCE_OFFICER_DECISION', ?, ?)`,
    `AUD-${crypto.randomBytes(5).toString("hex").toUpperCase()}`,
    verif.grievance_id,
    session.role,
    session.actorName,
    `Officer decision ${decision} on ${verif.evidence_id} (${verif.verification_id}). ${reason || params.reasonCode || ""}`.trim(),
    now
  );

  invalidateAllOperationalCaches();
  const updated = await loadVerificationReportById(verif.verification_id);
  return { ok: true as const, reviewId, verification: updated };
}

export async function getGrievanceEvidenceHistory(session: SessionContext, grievanceId: string) {
  if (!session.isAuthenticated || session.role === "CITIZEN") {
    return { ok: false as const, httpStatus: 403 as const, error: "Forbidden: authorized staff/officer role required." };
  }
  const db = await getDb();
  const verifications = await db.all<{ verification_id: string }>(
    `SELECT verification_id FROM evidence_verifications WHERE grievance_id = ? ORDER BY created_at DESC`,
    grievanceId
  );
  const reports: VerificationReportView[] = [];
  for (const v of verifications) {
    const rep = await loadVerificationReportById(v.verification_id);
    if (rep) reports.push(rep);
  }
  return { ok: true as const, grievanceId, reports };
}
