import React from "react";
import { getSessionContext, isStaffRole, listDemoAccounts } from "@/lib/auth";
import { getQueueBadgeCounts, listCategories, listDepartments } from "@/lib/grievance-service";
import { SAMPLE_TALUKAS } from "@/lib/triage";
import { AdminProvider } from "@/components/admin/AdminContext";
import { AdminShell } from "@/components/admin/AdminShell";

export const dynamic = "force-dynamic";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSessionContext();
  const [departments, categories, accounts, badgeCounts] = await Promise.all([
    listDepartments(),
    listCategories(),
    listDemoAccounts(),
    isStaffRole(session.role) ? getQueueBadgeCounts(session) : Promise.resolve(null),
  ]);

  return (
    <AdminProvider
      initialData={{
        session,
        accounts,
        departments,
        categories,
        talukas: SAMPLE_TALUKAS,
        badgeCounts,
      }}
    >
      <AdminShell>{children}</AdminShell>
    </AdminProvider>
  );
}
