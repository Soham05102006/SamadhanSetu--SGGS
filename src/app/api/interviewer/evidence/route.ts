import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getSessionContext, isStaffRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getAuthorizedInterviewSession, getInterviewSession } from "@/lib/interviewer/interview-engine";
import { GUEST_INTERVIEW_COOKIE, resolveInterviewOwner } from "@/lib/interviewer/session-auth";
import {
  deleteStorageObject,
  downloadStorageObject,
  GRIEVANCE_UPLOADS_BUCKET,
  uploadStorageObject,
} from "@/lib/supabase";

const MAX_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_MIMES: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/jpg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
};

function matchesImageMagicBytes(buf: Buffer, mime: string): boolean {
  if (buf.length < 12) return false;
  if (mime === "image/jpeg" || mime === "image/jpg") {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === "image/png") {
    return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mime === "image/webp") {
    return (
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  const form = await req.formData();
  const sessionId = String(form.get("sessionId") ?? "").trim();
  const draftId = String(form.get("draftId") ?? "DRF-1").trim();
  const file = form.get("file");

  const cookieStore = await cookies();
  const { ownerToken } = resolveInterviewOwner({
    userId: session.userId,
    guestCookie: cookieStore.get(GUEST_INTERVIEW_COOKIE)?.value,
    issueGuestIfMissing: false,
  });

  if (!sessionId || !ownerToken) {
    return NextResponse.json({ error: "Valid authorized interview sessionId is required." }, { status: 401 });
  }
  const authCheck = await getAuthorizedInterviewSession(sessionId, ownerToken);
  if (!authCheck.ok) {
    return NextResponse.json({ error: authCheck.error }, { status: authCheck.status });
  }
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Image file is required." }, { status: 400 });
  }

  const ext = ALLOWED_MIMES[file.type.toLowerCase()];
  if (!ext) {
    return NextResponse.json(
      { error: "Unsupported format. Only JPEG, JPG, PNG, and WEBP images are allowed." },
      { status: 400 }
    );
  }
  if (file.size <= 0 || file.size > MAX_BYTES) {
    return NextResponse.json(
      { error: "Image size must be between 1 byte and 5 MB." },
      { status: 400 }
    );
  }

  const buf = Buffer.from(await file.arrayBuffer());
  if (!matchesImageMagicBytes(buf, file.type.toLowerCase())) {
    return NextResponse.json(
      { error: "File content does not match declared image format." },
      { status: 400 }
    );
  }

  const evidenceId = `EVI-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const cleanSessionId = sessionId.replace(/[^a-zA-Z0-9_-]/g, "");
  const fileName = `${evidenceId}.${ext}`;
  const relPath = `interviewer/${cleanSessionId}/${fileName}`;
  await uploadStorageObject(GRIEVANCE_UPLOADS_BUCKET, relPath, buf, file.type.toLowerCase());

  const db = await getDb();
  const now = new Date().toISOString();
  await db.prepare(
    `INSERT INTO interviewer_evidence (
      evidence_id, session_id, draft_id, user_id, original_name, mime_type, size_bytes, storage_path, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    evidenceId,
    sessionId,
    draftId,
    session.userId ?? null,
    file.name.slice(0, 120),
    file.type.toLowerCase(),
    buf.length,
    relPath,
    now
  );

  // Sync evidence list on session JSON
  const state = await getInterviewSession(sessionId);
  if (state) {
    state.evidence = [
      ...(state.evidence ?? []),
      {
        evidenceId,
        draftId,
        originalName: file.name.slice(0, 120),
        mimeType: file.type.toLowerCase(),
        sizeBytes: buf.length,
        createdAt: now,
      },
    ];
    await db.prepare("UPDATE interviewer_sessions SET state_json = ?, updated_at = ? WHERE session_id = ?").run(
      JSON.stringify(state),
      now,
      sessionId
    );
  }

  return NextResponse.json(
    {
      ok: true,
      evidence: {
        evidenceId,
        draftId,
        originalName: file.name.slice(0, 120),
        mimeType: file.type.toLowerCase(),
        sizeBytes: buf.length,
        createdAt: now,
      },
    },
    { status: 201 }
  );
}

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const evidenceId = searchParams.get("evidenceId")?.trim();
  const sessionId = searchParams.get("sessionId")?.trim();

  if (!evidenceId || !sessionId) {
    return NextResponse.json({ error: "evidenceId and sessionId are required." }, { status: 400 });
  }

  const db = await getDb();
  const row = (await db
    .prepare("SELECT * FROM interviewer_evidence WHERE evidence_id = ? AND session_id = ?")
    .get(evidenceId, sessionId)) as Record<string, unknown> | undefined;

  if (!row) {
    return NextResponse.json({ error: "Evidence not found." }, { status: 404 });
  }

  const ownerId = row.user_id ? String(row.user_id) : null;
  const authorized =
    isStaffRole(session.role) || !ownerId || ownerId === session.userId;
  if (!authorized) {
    return NextResponse.json({ error: "Forbidden: unauthorized evidence access." }, { status: 403 });
  }

  const storagePath = String(row.storage_path).replace(/\\/g, "/");
  let bytes = await downloadStorageObject(GRIEVANCE_UPLOADS_BUCKET, storagePath);
  if (!bytes) {
    const absPath = path.join(process.cwd(), String(row.storage_path));
    if (fs.existsSync(absPath)) {
      bytes = fs.readFileSync(absPath);
    }
  }
  if (!bytes) {
    return NextResponse.json({ error: "Evidence file missing." }, { status: 404 });
  }

  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": String(row.mime_type),
      "Content-Disposition": `inline; filename="${String(row.original_name)}"`,
      "Cache-Control": "private, max-age=300",
    },
  });
}

export async function DELETE(req: Request) {
  const { searchParams } = new URL(req.url);
  const evidenceId = searchParams.get("evidenceId")?.trim();
  const sessionId = searchParams.get("sessionId")?.trim();
  if (!evidenceId || !sessionId) {
    return NextResponse.json({ error: "evidenceId and sessionId are required." }, { status: 400 });
  }

  const db = await getDb();
  const row = (await db
    .prepare("SELECT * FROM interviewer_evidence WHERE evidence_id = ? AND session_id = ?")
    .get(evidenceId, sessionId)) as Record<string, unknown> | undefined;
  if (!row) {
    return NextResponse.json({ error: "Evidence not found." }, { status: 404 });
  }

  const storagePath = String(row.storage_path).replace(/\\/g, "/");
  await deleteStorageObject(GRIEVANCE_UPLOADS_BUCKET, storagePath).catch(() => {});
  const absPath = path.join(process.cwd(), String(row.storage_path));
  if (fs.existsSync(absPath)) {
    fs.unlinkSync(absPath);
  }
  await db.prepare("DELETE FROM interviewer_evidence WHERE evidence_id = ?").run(evidenceId);

  const state = await getInterviewSession(sessionId);
  if (state) {
    state.evidence = (state.evidence ?? []).filter((e) => e.evidenceId !== evidenceId);
    await db.prepare("UPDATE interviewer_sessions SET state_json = ?, updated_at = ? WHERE session_id = ?").run(
      JSON.stringify(state),
      new Date().toISOString(),
      sessionId
    );
  }

  return NextResponse.json({ ok: true });
}
