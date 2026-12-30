import React, { Suspense } from "react";
import { CitizenPortal } from "@/components/CitizenPortal";
import { getSessionContext } from "@/lib/auth";
import { listCategories, listDepartments } from "@/lib/grievance-service";
import { SAMPLE_TALUKAS } from "@/lib/triage";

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

export default async function CitizenPage() {
  const [departments, categories, session] = await Promise.all([
    Promise.resolve(listDepartments()).catch(() => []),
    Promise.resolve(listCategories()).catch(() => []),
    getSessionContext().catch(() => GUEST_FALLBACK_SESSION),
  ]);

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gradient-to-b from-[#FDF8F3] to-[#FAEFE4] flex items-center justify-center text-sm text-[#4A423B]">
          नागरिक पोर्टल लोड होत आहे...
        </div>
      }
    >
      <CitizenPortal
        initialDepartments={departments}
        initialCategories={categories}
        initialTalukas={SAMPLE_TALUKAS}
        initialSession={session}
      />
    </Suspense>
  );
}
