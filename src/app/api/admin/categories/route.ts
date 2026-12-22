import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  createCategory,
  deleteCategorySafe,
  listCategoriesWithStats,
  updateCategory,
} from "@/lib/org-config-service";

export async function GET() {
  const session = await getSessionContext();
  const res = await listCategoriesWithStats(session);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as Parameters<typeof createCategory>[1];
  const res = await createCategory(session, body);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { status: 201 });
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as Parameters<typeof updateCategory>[1];
  const res = await updateCategory(session, body);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function DELETE(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const categoryId = searchParams.get("categoryId") ?? "";
  if (!categoryId) {
    return NextResponse.json({ error: "categoryId is required." }, { status: 400 });
  }
  const res = await deleteCategorySafe(session, categoryId);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
