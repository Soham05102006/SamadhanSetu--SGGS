import { NextResponse } from "next/server";
import { searchAdminPortal } from "@/lib/admin-service";
import { getSessionContext } from "@/lib/auth";

export async function GET(req: Request) {
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q") ?? "";
  const res = await searchAdminPortal(session, q);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

