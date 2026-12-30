import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  getStaffTaskDetail,
  performStaffTaskAction,
  submitStaffTaskEvidence,
} from "@/lib/field-staff-service";

export const dynamic = "force-dynamic";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  const res = await getStaffTaskDetail(session, decodeURIComponent(id).trim().toUpperCase());
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  return NextResponse.json(res);
}

export async function PATCH(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  const body = (await req.json().catch(() => ({}))) as {
    action?:
      | "START_WORK"
      | "UPDATE_PROGRESS"
      | "REPORT_INCOMPLETE"
      | "APPROVE_COMPLETION"
      | "RETURN_FOR_CORRECTION"
      | "CANCEL_TASK";
    note?: string;
    reason?: string;
  };
  if (!body.action) {
    return NextResponse.json({ error: "action is required." }, { status: 400 });
  }
  const res = await performStaffTaskAction(
    session,
    decodeURIComponent(id).trim().toUpperCase(),
    body.action,
    { note: body.note, reason: body.reason }
  );
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  return NextResponse.json(res);
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const session = await getSessionContext();
  const contentType = req.headers.get("content-type") ?? "";
  let completionStatus: "COMPLETED" | "INCOMPLETE" = "COMPLETED";
  let workPerformed = "";
  let completionNotes = "";
  let incompleteReason = "";
  let workCompletedDate = "";
  let submittedLat: number | null = null;
  let submittedLng: number | null = null;
  let submittedAccuracyM: number | null = null;
  let files: File[] = [];

  if (contentType.includes("multipart/form-data")) {
    const form = await req.formData();
    completionStatus =
      String(form.get("completionStatus") ?? "COMPLETED") === "INCOMPLETE"
        ? "INCOMPLETE"
        : "COMPLETED";
    workPerformed = String(form.get("workPerformed") ?? "");
    completionNotes = String(form.get("completionNotes") ?? "");
    incompleteReason = String(form.get("incompleteReason") ?? "");
    workCompletedDate = String(form.get("workCompletedDate") ?? "");
    const latRaw = form.get("submittedLat");
    const lngRaw = form.get("submittedLng");
    const accRaw = form.get("submittedAccuracyM");
    if (latRaw !== null && latRaw !== "" && Number.isFinite(Number(latRaw))) submittedLat = Number(latRaw);
    if (lngRaw !== null && lngRaw !== "" && Number.isFinite(Number(lngRaw))) submittedLng = Number(lngRaw);
    if (accRaw !== null && accRaw !== "" && Number.isFinite(Number(accRaw))) submittedAccuracyM = Number(accRaw);
    files = form.getAll("files").filter((v): v is File => v instanceof File);
  } else {
    const body = (await req.json().catch(() => ({}))) as Record<string, unknown>;
    completionStatus = body.completionStatus === "INCOMPLETE" ? "INCOMPLETE" : "COMPLETED";
    workPerformed = String(body.workPerformed ?? "");
    completionNotes = String(body.completionNotes ?? "");
    incompleteReason = String(body.incompleteReason ?? "");
    workCompletedDate = String(body.workCompletedDate ?? "");
    if (typeof body.submittedLat === "number" && Number.isFinite(body.submittedLat)) submittedLat = body.submittedLat;
    if (typeof body.submittedLng === "number" && Number.isFinite(body.submittedLng)) submittedLng = body.submittedLng;
    if (typeof body.submittedAccuracyM === "number" && Number.isFinite(body.submittedAccuracyM)) submittedAccuracyM = body.submittedAccuracyM;
  }

  const res = await submitStaffTaskEvidence(
    session,
    decodeURIComponent(id).trim().toUpperCase(),
    {
      completionStatus,
      workPerformed,
      completionNotes,
      incompleteReason,
      workCompletedDate,
      submittedLat,
      submittedLng,
      submittedAccuracyM,
      files,
    }
  );
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.httpStatus });
  return NextResponse.json(res, { status: 201 });
}
