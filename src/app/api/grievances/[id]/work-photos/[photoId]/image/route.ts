import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getWorkPhotoBinary } from "@/lib/work-photo-service";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string; photoId: string }> }
) {
  const { id, photoId } = await context.params;
  const session = await getSessionContext();
  const res = await getWorkPhotoBinary(
    session,
    decodeURIComponent(id).trim(),
    decodeURIComponent(photoId).trim()
  );
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }

  return new NextResponse(new Uint8Array(res.buffer), {
    status: 200,
    headers: {
      "Content-Type": res.mimeType,
      "Content-Disposition": `inline; filename="${res.originalName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
