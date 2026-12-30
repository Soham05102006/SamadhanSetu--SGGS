import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { getStaffTaskDetail } from "@/lib/field-staff-service";
import { StaffTaskDetailPageClient } from "@/components/field-staff/StaffTaskDetailPageClient";

export const dynamic = "force-dynamic";

export default async function StaffTaskDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const taskId = decodeURIComponent(id).trim().toUpperCase();
  const session = await getSessionContext();

  if (!session.isAuthenticated || !session.userId) {
    redirect(`/login?next=${encodeURIComponent(`/field-staff/tasks/${taskId}`)}`);
  }

  if (session.role === "CITIZEN") {
    redirect("/citizen");
  }

  const detail = await getStaffTaskDetail(session, taskId);
  if (!detail.ok) {
    return (
      <div className="min-h-screen bg-[#FAF5ED] flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 p-6 text-center space-y-3">
          <h1 className="text-lg font-bold text-[#142B4A]">Task Unavailable</h1>
          <p className="text-sm text-slate-600">{detail.error}</p>
          <a
            href={session.role === "DEPT_STAFF" ? "/field-staff" : "/staff"}
            className="inline-flex items-center justify-center h-9 px-4 rounded-lg bg-[#C65325] text-white text-xs font-semibold"
          >
            Back to Portal
          </a>
        </div>
      </div>
    );
  }

  return (
    <StaffTaskDetailPageClient
      initialTask={detail.task}
      initialEvidence={detail.evidence}
      sessionRole={session.role}
      actorName={session.actorName}
    />
  );
}
