"use client";

import React from "react";
import { useAdminContext } from "@/components/admin/AdminContext";
import { ActiveSessionsPageView } from "@/components/profile/ActiveSessionsPageView";

export default function AdminSessionsPage() {
  const { session } = useAdminContext();
  return <ActiveSessionsPageView readOnly={Boolean(session?.isSupervisory && session?.readOnly)} />;
}
