import React from "react";
import { redirect } from "next/navigation";
import { CitizenProfileDashboard } from "@/components/citizen/CitizenProfileDashboard";
import { getSessionContext } from "@/lib/auth";
import { getCitizenProfileData } from "@/lib/citizen-profile-service";
import { listDepartments } from "@/lib/grievance-service";
import { SAMPLE_TALUKAS } from "@/lib/triage";

export const dynamic = "force-dynamic";

export default async function CitizenProfilePage() {
  const session = await getSessionContext();

  if (!session.isAuthenticated || !session.userId) {
    redirect("/login");
  }
  if (session.role !== "CITIZEN") {
    redirect("/profile");
  }

  const [departments, initialProfileData] = await Promise.all([
    listDepartments(),
    getCitizenProfileData(session.userId),
  ]);

  return (
    <CitizenProfileDashboard
      initialSession={session}
      departments={departments}
      talukas={SAMPLE_TALUKAS}
      initialProfileData={initialProfileData}
    />
  );
}
