import React, { Suspense } from "react";
import { CitizenPortal } from "@/components/CitizenPortal";

export default function CitizenPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#f4f9f6] text-sm text-[#143d2b]">
          Loading Citizen Portal...
        </div>
      }
    >
      <CitizenPortal />
    </Suspense>
  );
}

