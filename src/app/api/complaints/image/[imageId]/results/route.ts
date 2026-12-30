import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  getImageAnalysisResults,
  getProtectedImageBinary,
} from "@/lib/image-vision-service";

export async function GET(
  req: Request,
  context: { params: Promise<{ imageId: string }> }
) {
  const { imageId } = await context.params;
  const session = await getSessionContext();
  const { searchParams } = new URL(req.url);
  const raw = searchParams.get("raw") === "1";

  if (raw) {
    const bin = await getProtectedImageBinary(session, imageId);
    if (!bin.ok) {
      return NextResponse.json({ error: bin.error }, { status: bin.httpStatus });
    }
    const safeName = bin.filename.replace(/[^\w.\- ]/g, "_");
    return new NextResponse(new Uint8Array(bin.bytes), {
      headers: {
        "Content-Type": bin.mimeType,
        "Content-Disposition": `inline; filename="${safeName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store, max-age=0",
      },
    });
  }

  const res = await getImageAnalysisResults(session, imageId);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { status: 200 });
}
