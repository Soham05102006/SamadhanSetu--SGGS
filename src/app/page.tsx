import React from "react";
import { HomePageClient } from "@/components/HomePageClient";
import { getSessionContext } from "@/lib/auth";
import {
  getPublicLatestUpdates,
  getPublicPortalStats,
  listDepartments,
} from "@/lib/grievance-service";

export const dynamic = "force-dynamic";

const GUEST_FALLBACK_SESSION = {
  userId: null,
  isAuthenticated: false,
  role: "CITIZEN" as const,
  actorName: "Guest User",
  departmentId: null,
  categoryId: null,
  departmentIds: [],
  categoryIds: [],
};

export default async function PublicLandingPage() {
  const [departments, stats, latestUpdates, session] = await Promise.all([
    Promise.resolve(listDepartments()).catch(() => []),
    Promise.resolve(getPublicPortalStats()).catch(() => ({
      totalDepartments: 20,
      totalCategories: 30,
      totalComplaints: 0,
      resolvedComplaints: 0,
      processingComplaints: 0,
    })),
    Promise.resolve(getPublicLatestUpdates(5)).catch(() => []),
    getSessionContext().catch(() => GUEST_FALLBACK_SESSION),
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
