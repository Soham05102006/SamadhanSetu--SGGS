import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  assertInternalStaffSession,
  readStaffAvatarFile,
  removeStaffAvatar,
  saveStaffAvatar,
} from "@/lib/profile-service";

export async function GET() {
  const session = await getSessionContext();
  const check = assertInternalStaffSession(session);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const res = await readStaffAvatarFile(session);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.status });
  }

  return new NextResponse(new Uint8Array(res.bytes), {
    status: 200,
    headers: {
      "Content-Type": res.mime,
      "Cache-Control": "private, no-store, max-age=0",
    },
  });
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  const check = assertInternalStaffSession(session);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const formData = await req.formData().catch(() => null);
  const file = formData?.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Please attach an image file." }, { status: 400 });
  }

  const result = await saveStaffAvatar(session, file);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ ok: true, avatar_url: result.avatar_url });
}

export async function DELETE() {
  const session = await getSessionContext();
  const check = assertInternalStaffSession(session);
  if (!check.ok) {
    return NextResponse.json({ error: check.error }, { status: check.status });
  }

  const result = await removeStaffAvatar(session);
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }

  return NextResponse.json({ ok: true });
}
