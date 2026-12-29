import React from "react";
import { HomePageClient } from "@/components/HomePageClient";
import { listPublicAnnouncements } from "@/lib/announcements-service";
import { getSessionContext } from "@/lib/auth";
import { getPublicPortalStats } from "@/lib/grievance-service";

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
  const [stats, session, announcements] = await Promise.all([
    Promise.resolve(getPublicPortalStats()).catch(() => ({
      totalDepartments: 20,
      totalCategories: 30,
      totalComplaints: 0,
      resolvedComplaints: 0,
      processingComplaints: 0,
    })),
    getSessionContext().catch(() => GUEST_FALLBACK_SESSION),
    listPublicAnnouncements(),
  ]);

  return (
    <HomePageClient
      departments={[]}
      stats={stats}
      announcements={announcements}
      initialSession={session}
    />
  );
}
