import React from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth";
import { listDepartments } from "@/lib/grievance-service";
import { FieldStaffPortal } from "@/components/field-staff/FieldStaffPortal";

export const dynamic = "force-dynamic";

export default async function FieldStaffPage() {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    redirect("/login");
  }
  if (session.role !== "DEPT_STAFF") {
    return (
      <div className="min-h-screen bg-[#F8FAFC] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white rounded-xl border border-[#E2E8F0] p-6 text-center space-y-3">
          <h1 className="text-lg font-bold text-[#142B49]">Department Staff Access Required</h1>
          <p className="text-xs text-[#64748B]">
            This portal is restricted to Department Staff accounts. Use your Department Officer or Admin workbench instead.
          </p>
          <div className="flex justify-center gap-2 pt-2">
            <Link
              href={session.role === "ADMIN" ? "/admin" : session.role === "CITIZEN" ? "/citizen" : "/staff"}
              className="px-4 py-2 rounded-lg bg-[#142B49] text-white text-xs font-semibold"
            >
              Go to My Portal
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const departments = await listDepartments();

  return <FieldStaffPortal initialSession={session} departments={departments} />;
}
