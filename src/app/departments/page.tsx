import React from "react";
import { PublicFooter } from "@/components/PublicFooter";
import { PublicNavbar } from "@/components/PublicNavbar";
import { DepartmentDirectoryView } from "@/components/DepartmentDirectoryView";
import { listDepartmentSummaries } from "@/lib/grievance-service";

export const dynamic = "force-dynamic";

export default async function DepartmentsDirectoryPage() {
  const summaries = await listDepartmentSummaries();

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#17212B]">
      <PublicNavbar activePath="departments" />
      <DepartmentDirectoryView summaries={summaries} />
      <PublicFooter />
    </div>
  );
}
