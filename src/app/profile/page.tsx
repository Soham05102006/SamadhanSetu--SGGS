import React from "react";
import { redirect } from "next/navigation";
import { ProfileRouteShell } from "@/components/profile/ProfileRouteShell";
import { getSessionContext, listDemoAccounts } from "@/lib/auth";
import { getQueueBadgeCounts, listCategories, listDepartments } from "@/lib/grievance-service";
import { SAMPLE_TALUKAS } from "@/lib/triage";

export const dynamic = "force-dynamic";

export default async function UniversalProfileRoutePage() {
  const session = await getSessionContext();

  // Strict server-side Citizen exclusion
  if (!session.userId || session.role === "CITIZEN") {
    redirect("/citizen");
  }

  const [departments, categories, accounts, badgeCounts] = await Promise.all([
    listDepartments(),
    listCategories(),
    listDemoAccounts(),
    getQueueBadgeCounts(session),
  ]);

  return (
    <ProfileRouteShell
      initialData={{
        session,
        accounts,
        departments,
        categories,
        talukas: SAMPLE_TALUKAS,
        badgeCounts,
      }}
    />
  );
}
