import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getComplaintImageDetections } from "@/lib/image-vision-service";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  const res = await getComplaintImageDetections(session, id);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { status: 200 });
}
