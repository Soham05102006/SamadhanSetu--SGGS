"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { DepartmentMapView } from "@/components/DepartmentMapView";
import { useAdminContext } from "@/components/admin/AdminContext";

export default function RegionalMapPage() {
  const router = useRouter();
  const { session, departments, categories } = useAdminContext();
  if (!session) return null;

  return (
    <DepartmentMapView
      session={session}
      departments={departments}
      categories={categories}
      onOpenCase={(gid) => router.push(`/admin/complaints?grievanceId=${encodeURIComponent(gid)}`)}
    />
  );
}
