"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { UserManagementPanel } from "@/components/UserManagementPanel";

export default function CitizenManagementPage() {
  const router = useRouter();
  return (
    <UserManagementPanel
      onOpenCase={(gid) => router.push(`/admin/complaints?grievanceId=${encodeURIComponent(gid)}`)}
    />
  );
}
