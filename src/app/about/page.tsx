import React from "react";
import { AboutPageClient } from "@/components/AboutPageClient";
import { getSessionContext } from "@/lib/auth";
import { getPublicPortalStats } from "@/lib/grievance-service";

export const dynamic = "force-dynamic";

export default async function AboutPage() {
  const [stats, session] = await Promise.all([
    Promise.resolve(getPublicPortalStats()),
    getSessionContext(),
  ]);

  return <AboutPageClient stats={stats} initialSession={session} />;
}
