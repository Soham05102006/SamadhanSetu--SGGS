import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  getInterviewerAvatarStatus,
  readInterviewerAvatarFile,
  resetInterviewerAvatar,
  saveInterviewerAvatar,
} from "@/lib/interviewer/avatar-config";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  if (searchParams.get("image") === "1") {
    const fileRes = await readInterviewerAvatarFile();
    if (!fileRes.ok) {
      return NextResponse.json({ error: fileRes.error }, { status: fileRes.status });
    }
    return new NextResponse(new Uint8Array(fileRes.bytes), {
      status: 200,
      headers: {
        "Content-Type": fileRes.mimeType,
        "Cache-Control": "no-store, max-age=0",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const status = await getInterviewerAvatarStatus();
  return NextResponse.json(status, {
    headers: { "Cache-Control": "no-store, max-age=0" },
  });
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated) {
    return NextResponse.json({ error: "Unauthorized: authentication required." }, { status: 401 });
  }
  if (session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: ADMIN role required to upload Virtual Interviewer avatar." },
      { status: 403 }
    );
  }

  const formData = await req.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Please select an avatar image file (PNG, JPG, JPEG, or WebP)." }, { status: 400 });
  }

  const arrayBuf = await file.arrayBuffer();
  const res = await saveInterviewerAvatar(session, {
    buffer: Buffer.from(arrayBuf),
    mimeType: file.type,
    originalName: file.name,
  });

  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }

  return NextResponse.json({ ok: true, ...res.status }, { status: 201 });
}

export async function DELETE() {
  const session = await getSessionContext();
  if (!session.isAuthenticated) {
    return NextResponse.json({ error: "Unauthorized: authentication required." }, { status: 401 });
  }
  if (session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: ADMIN role required to reset Virtual Interviewer avatar." },
      { status: 403 }
    );
  }

  await resetInterviewerAvatar(session);
  return NextResponse.json({ ok: true, mode: "ANIMATED_2D" }, { status: 200 });
}
