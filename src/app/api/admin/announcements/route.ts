import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  createAnnouncement,
  deleteAnnouncement,
  listAdminAnnouncements,
  updateAnnouncement,
  type AnnouncementMutationInput,
} from "@/lib/announcements-service";

export async function GET() {
  const session = await getSessionContext();
  const res = await listAdminAnnouncements(session);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as AnnouncementMutationInput;
  const res = await createAnnouncement(session, body);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { status: 201 });
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as Partial<AnnouncementMutationInput> & { id: string };
  const res = await updateAnnouncement(session, body);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function DELETE(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id") ?? "";
  if (!id) {
    return NextResponse.json({ error: "id is required." }, { status: 400 });
  }
  const res = await deleteAnnouncement(session, id);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
