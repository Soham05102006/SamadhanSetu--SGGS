import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getSuggestionAttachmentFile } from "@/lib/announcement-suggestions-service";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  const res = await getSuggestionAttachmentFile(session, id);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }

  const safeName = res.fileName.replace(/[^\w.\- ]/g, "_");
  return new NextResponse(new Uint8Array(res.data), {
    headers: {
      "Content-Type": res.mimeType,
      "Content-Disposition": `inline; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store, max-age=0",
    },
  });
}
