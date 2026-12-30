import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getGrievanceTaskEvidenceFile } from "@/lib/task-dependency-service";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ evidenceId: string }> }
) {
  const { evidenceId } = await context.params;
  const session = await getSessionContext();
  const res = await getGrievanceTaskEvidenceFile(session, decodeURIComponent(evidenceId).trim());
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return new NextResponse(new Uint8Array(res.data), {
    headers: {
      "Content-Type": res.mimeType,
      "Content-Disposition": `inline; filename="${res.fileName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store, max-age=0",
    },
  });
}
