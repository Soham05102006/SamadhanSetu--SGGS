"use client";

import React from "react";
import { useAdminContext } from "@/components/admin/AdminContext";
import { AdminAccessDenied } from "@/components/admin/AdminShell";
import { SecurityEventsPanel } from "@/components/admin/SecurityEventsPanel";

export default function AdminSecurityEventsPage() {
  const { session } = useAdminContext();

  if (!session?.isAuthenticated || session.role !== "ADMIN") {
    return (
      <AdminAccessDenied
        requiredRole="Super Admin (ADMIN)"
        message="Only system administrators can inspect AI security events and prompt-injection logs."
        fallbackHref="/admin/complaints"
        fallbackLabel="Go to All Complaints"
      />
    );
  }

  return <SecurityEventsPanel />;
}
