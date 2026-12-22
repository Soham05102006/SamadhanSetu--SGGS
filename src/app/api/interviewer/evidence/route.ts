import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextResponse } from "next/server";
import { getSessionContext, isStaffRole } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { getInterviewSession } from "@/lib/interviewer/interview-engine";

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

  if (!sessionId || !getInterviewSession(sessionId)) {
    return NextResponse.json({ error: "Valid interview sessionId is required." }, { status: 400 });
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
  const relDir = path.join("data", "uploads", "interviewer", sessionId.replace(/[^a-zA-Z0-9_-]/g, ""));
  const absDir = path.join(process.cwd(), relDir);
  fs.mkdirSync(absDir, { recursive: true });

  const fileName = `${evidenceId}.${ext}`;
  const relPath = path.join(relDir, fileName);
  fs.writeFileSync(path.join(process.cwd(), relPath), buf);

  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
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
  const state = getInterviewSession(sessionId);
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
    db.prepare("UPDATE interviewer_sessions SET state_json = ?, updated_at = ? WHERE session_id = ?").run(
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

  const db = getDb();
  const row = db
    .prepare("SELECT * FROM interviewer_evidence WHERE evidence_id = ? AND session_id = ?")
    .get(evidenceId, sessionId) as Record<string, unknown> | undefined;

  if (!row) {
    return NextResponse.json({ error: "Evidence not found." }, { status: 404 });
  }

  const ownerId = row.user_id ? String(row.user_id) : null;
  const authorized =
    isStaffRole(session.role) || !ownerId || ownerId === session.userId;
  if (!authorized) {
    return NextResponse.json({ error: "Forbidden: unauthorized evidence access." }, { status: 403 });
  }

  const absPath = path.join(process.cwd(), String(row.storage_path));
  if (!fs.existsSync(absPath)) {
    return NextResponse.json({ error: "Evidence file missing." }, { status: 404 });
  }

  return new NextResponse(fs.readFileSync(absPath), {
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

  const db = getDb();
  const row = db
    .prepare("SELECT * FROM interviewer_evidence WHERE evidence_id = ? AND session_id = ?")
    .get(evidenceId, sessionId) as Record<string, unknown> | undefined;
  if (!row) {
    return NextResponse.json({ error: "Evidence not found." }, { status: 404 });
  }

  const absPath = path.join(process.cwd(), String(row.storage_path));
  if (fs.existsSync(absPath)) {
    fs.unlinkSync(absPath);
  }
  db.prepare("DELETE FROM interviewer_evidence WHERE evidence_id = ?").run(evidenceId);

  const state = getInterviewSession(sessionId);
  if (state) {
    state.evidence = (state.evidence ?? []).filter((e) => e.evidenceId !== evidenceId);
    db.prepare("UPDATE interviewer_sessions SET state_json = ?, updated_at = ? WHERE session_id = ?").run(
      JSON.stringify(state),
      new Date().toISOString(),
      sessionId
    );
  }

  return NextResponse.json({ ok: true });
}
