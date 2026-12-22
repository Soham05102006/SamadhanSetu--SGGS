import React, { Suspense } from "react";
import { CitizenPortal } from "@/components/CitizenPortal";
import { getSessionContext } from "@/lib/auth";
import { listCategories, listDepartments } from "@/lib/grievance-service";
import { SAMPLE_TALUKAS } from "@/lib/triage";

export const dynamic = "force-dynamic";

export default async function CitizenPage() {
  const [departments, categories, session] = await Promise.all([
    Promise.resolve(listDepartments()),
    Promise.resolve(listCategories()),
    getSessionContext(),
  ]);

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-gradient-to-b from-[#FDF8F3] to-[#FAEFE4] flex items-center justify-center text-sm text-[#4A423B]">
          Loading Citizen Portal...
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
