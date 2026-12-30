"use client";

import React from "react";
import { AiMonitoringPanel } from "@/components/admin/AiMonitoringPanel";
import { RepairShowcaseManager } from "@/components/admin/RepairShowcaseManager";

export default function AdminAiMonitoringPage() {
  return (
    <div className="space-y-6">
      <AiMonitoringPanel />
      <RepairShowcaseManager />
    </div>
  );
}
