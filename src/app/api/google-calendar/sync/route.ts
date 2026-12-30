import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getStaffTaskDetail } from "@/lib/field-staff-service";
import {
  syncAllPendingTasksForStaff,
  syncTaskToGoogleCalendar,
} from "@/lib/google-calendar/google-calendar-service";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Unauthorized: authentication required." }, { status: 401 });
  }
  if (session.role === "CITIZEN") {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  const origin = new URL(req.url).origin;
  const body = (await req.json().catch(() => ({}))) as { taskId?: string };

  if (body.taskId?.trim()) {
    const taskId = body.taskId.trim().toUpperCase();
    const detail = await getStaffTaskDetail(session, taskId);
    if (!detail.ok) {
      return NextResponse.json({ error: detail.error }, { status: detail.httpStatus });
    }
    const syncRes = await syncTaskToGoogleCalendar(taskId, session.userId, {
      requestOrigin: origin,
    });
    return NextResponse.json(syncRes, { status: syncRes.ok ? 200 : 200 });
  }

  const summary = await syncAllPendingTasksForStaff(session.userId, session.userId, origin);
  return NextResponse.json({ ok: true, ...summary });
}
