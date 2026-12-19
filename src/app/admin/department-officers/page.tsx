"use client";

import React from "react";
import { OfficersManagementPanel } from "@/components/admin/OfficersManagementPanel";

export default function DepartmentOfficersPage() {
  return <OfficersManagementPanel officerType="DEPT_OFFICER" />;
}
