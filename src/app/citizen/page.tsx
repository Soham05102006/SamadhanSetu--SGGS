import React, { Suspense } from "react";
import { CitizenPortal } from "@/components/CitizenPortal";

export default function CitizenPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-sm text-[#142B4A]">
          Loading Citizen Portal...
        </div>
      }
    >
      <CitizenPortal />
    </Suspense>
  );
}

