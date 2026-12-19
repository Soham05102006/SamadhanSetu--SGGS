import React from "react";
import { HomePageClient } from "@/components/HomePageClient";
import {
  getPublicLatestUpdates,
  getPublicPortalStats,
  listDepartments,
} from "@/lib/grievance-service";

export const dynamic = "force-dynamic";

export default function PublicLandingPage() {
  const departments = listDepartments();
  const stats = getPublicPortalStats();
  const latestUpdates = getPublicLatestUpdates(5);

  return (
    <HomePageClient
      departments={departments}
      stats={stats}
      latestUpdates={latestUpdates}
    />
  );
}
