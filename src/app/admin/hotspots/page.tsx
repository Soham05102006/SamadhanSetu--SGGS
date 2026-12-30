"use client";

import React from "react";
import { useAdminContext } from "@/components/admin/AdminContext";
import { AdminAccessDenied } from "@/components/admin/AdminShell";
import { HotspotsPanel } from "@/components/admin/HotspotsPanel";

export default function AdminHotspotsPage() {
  const { session } = useAdminContext();

  if (!session?.isAuthenticated || session.role !== "ADMIN") {
    return (
      <AdminAccessDenied
        requiredRole="Super Admin (ADMIN)"
        message="Only authorized administrators can access the Recurring Hotspot Detection Engine."
        fallbackHref="/admin/complaints"
        fallbackLabel="Go to All Complaints"
      />
    );
  }

  return <HotspotsPanel />;
}
