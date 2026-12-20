"use client";

import React, { useState } from "react";
import { DepartmentMapView } from "@/components/DepartmentMapView";
import { useAdminContext } from "@/components/admin/AdminContext";
import { ComplaintDetailModal } from "@/components/admin/ComplaintDetailModal";

export default function RegionalMapPage() {
  const { session, departments, categories, showToast, refreshBadgeCounts } = useAdminContext();
  const [selectedGrievanceId, setSelectedGrievanceId] = useState<string | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);

  if (!session) return null;

  return (
    <>
      <DepartmentMapView
        session={session}
        departments={departments}
        categories={categories}
        onOpenCase={(gid) => {
          setSelectedGrievanceId(gid);
          setIsDetailModalOpen(true);
        }}
      />

      <ComplaintDetailModal
        grievanceId={selectedGrievanceId}
        isOpen={isDetailModalOpen}
        onClose={() => setIsDetailModalOpen(false)}
        categories={categories}
        departments={departments}
        showToast={showToast}
        onActionSuccess={refreshBadgeCounts}
      />
    </>
  );
}
