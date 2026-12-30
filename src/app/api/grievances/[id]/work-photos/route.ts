import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  listWorkPhotos,
  uploadWorkPhotos,
  verifyWorkPhotos,
  type WorkPhotoCategory,
} from "@/lib/work-photo-service";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  const result = await listWorkPhotos(session, decodeURIComponent(id).trim());
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  }
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const form = await req.formData().catch(() => null);
  if (!form) {
    return NextResponse.json({ error: "Expected multipart/form-data payload." }, { status: 400 });
  }

  const rawCat = String(form.get("category") ?? "AFTER").toUpperCase();
  if (rawCat !== "BEFORE" && rawCat !== "PROGRESS" && rawCat !== "AFTER") {
    return NextResponse.json(
      { error: "Invalid image category. Must be BEFORE, PROGRESS, or AFTER." },
      { status: 400 }
    );
  }
  const description = String(form.get("description") ?? "");
  const files = [
    ...form.getAll("photos"),
    ...form.getAll("files"),
    ...form.getAll("attachments"),
  ].filter((v): v is File => v instanceof File && v.size > 0);

  const result = await uploadWorkPhotos(session, decodeURIComponent(id).trim(), {
    category: rawCat as WorkPhotoCategory,
    description,
    files,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  }
  return NextResponse.json(result, { status: 201 });
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  const body = (await req.json().catch(() => ({}))) as {
    action?: "APPROVE" | "REJECT" | "REQUEST_MORE_PHOTOS";
    photoId?: string;
    note?: string;
  };

  if (
    body.action !== "APPROVE" &&
    body.action !== "REJECT" &&
    body.action !== "REQUEST_MORE_PHOTOS"
  ) {
    return NextResponse.json(
      { error: "Invalid action. Must be APPROVE, REJECT, or REQUEST_MORE_PHOTOS." },
      { status: 400 }
    );
  }

  const result = await verifyWorkPhotos(session, decodeURIComponent(id).trim(), {
    action: body.action,
    photoId: body.photoId,
    note: body.note,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  }
  return NextResponse.json(result);
}
