import React from "react";
import { HomePageClient } from "@/components/HomePageClient";
import { getSessionContext } from "@/lib/auth";
import {
  getPublicLatestUpdates,
  getPublicPortalStats,
  listDepartments,
} from "@/lib/grievance-service";

export const dynamic = "force-dynamic";

export default async function PublicLandingPage() {
  const [departments, stats, latestUpdates, session] = await Promise.all([
    Promise.resolve(listDepartments()),
    Promise.resolve(getPublicPortalStats()),
    Promise.resolve(getPublicLatestUpdates(5)),
    getSessionContext(),
  ]);

  return (
    <HomePageClient
      departments={departments}
      stats={stats}
      latestUpdates={latestUpdates}
      initialSession={session}
    />
  );
}
