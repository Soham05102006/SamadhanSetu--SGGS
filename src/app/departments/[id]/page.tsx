import React from "react";
import { notFound } from "next/navigation";
import { PublicFooter } from "@/components/PublicFooter";
import { PublicNavbar } from "@/components/PublicNavbar";
import { DepartmentDetailView } from "@/components/DepartmentDetailView";
import { getDepartmentOverview } from "@/lib/grievance-service";

export const dynamic = "force-dynamic";

export default async function DepartmentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const overview = getDepartmentOverview(id.toUpperCase());
  if (!overview) {
    notFound();
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC]">
      <PublicNavbar activePath="departments" />
      <DepartmentDetailView data={overview} />
      <PublicFooter />
    </div>
  );
}
