"use client";

import React from "react";
import { CommunicationCenterPanel } from "@/components/admin/CommunicationCenterPanel";
import { EmailNotificationHistoryPanel } from "@/components/admin/EmailNotificationHistoryPanel";

export default function AdminCommunicationPage() {
  return (
    <div className="space-y-5">
      <CommunicationCenterPanel />
      <EmailNotificationHistoryPanel />
    </div>
  );
}
