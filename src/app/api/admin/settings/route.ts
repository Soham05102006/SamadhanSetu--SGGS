import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  getAdminSettingsAndPermissions,
  updateAdminSettingsOrPermissions,
} from "@/lib/settings-service";

export async function GET() {
  const session = await getSessionContext();
  const res = await getAdminSettingsAndPermissions(session);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  const body = (await req.json()) as Parameters<typeof updateAdminSettingsOrPermissions>[1];
  const res = await updateAdminSettingsOrPermissions(session, body);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res);
}
