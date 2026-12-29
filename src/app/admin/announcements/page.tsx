"use client";

import React from "react";
import { useAdminContext } from "@/components/admin/AdminContext";
import { AdminAccessDenied } from "@/components/admin/AdminShell";
import { AnnouncementsManagerPanel } from "@/components/admin/AnnouncementsManagerPanel";

export default function AdminAnnouncementsPage() {
  const { session } = useAdminContext();

  if (!session?.isAuthenticated || session.role !== "ADMIN") {
    return (
      <AdminAccessDenied
        requiredRole="Super Admin (ADMIN)"
        message="Only system administrators can add, edit, or delete public Latest Updates."
        fallbackHref="/admin/complaints"
        fallbackLabel="Go to All Complaints"
      />
    );
  }

  return <AnnouncementsManagerPanel />;
}
