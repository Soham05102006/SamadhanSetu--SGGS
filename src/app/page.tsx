import React from "react";
import { HomePageClient } from "@/components/HomePageClient";
import { getPublicPortalStats, listDepartments } from "@/lib/grievance-service";

export const dynamic = "force-dynamic";

export default function PublicLandingPage() {
  const departments = listDepartments();
  const stats = getPublicPortalStats();

  return <HomePageClient departments={departments} stats={stats} />;
}
