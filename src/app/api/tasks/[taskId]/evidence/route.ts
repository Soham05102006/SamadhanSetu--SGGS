import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  getGrievanceTaskEvidenceList,
  uploadGrievanceTaskEvidence,
} from "@/lib/task-dependency-service";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const { taskId } = await context.params;
  const session = await getSessionContext();
  const res = await getGrievanceTaskEvidenceList(session, decodeURIComponent(taskId).trim());
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(
  req: Request,
  context: { params: Promise<{ taskId: string }> }
) {
  const { taskId } = await context.params;
  const session = await getSessionContext();
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json(
      { error: "Read-only Admin Supervisory Mode: return to Admin to upload evidence." },
      { status: 403 }
    );
  }

  const contentType = req.headers.get("content-type") ?? "";
  let workPerformed = "";
  let completionRemarks = "";
  let submitForApproval = true;
  let files: File[] = [];

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    workPerformed = String(form.get("workPerformed") ?? "");
    completionRemarks = String(form.get("completionRemarks") ?? "");
    const rawSubmit = form.get("submitForApproval");
    submitForApproval = rawSubmit === null ? true : String(rawSubmit) !== "false";
    files = form.getAll("files").filter((v): v is File => v instanceof File);
  } else {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    workPerformed = String(body.workPerformed ?? "");
    completionRemarks = String(body.completionRemarks ?? "");
    submitForApproval = body.submitForApproval === false ? false : true;
  }

  const res = await uploadGrievanceTaskEvidence(session, decodeURIComponent(taskId).trim(), {
    workPerformed,
    completionRemarks,
    submitForApproval,
    files,
  });
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  }
  return NextResponse.json(res, { status: 201 });
}
