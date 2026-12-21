"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function LeaveReassignmentRedirectPage() {
  const router = useRouter();
  useEffect(() => {
    router.replace("/admin/requests?tab=leave");
  }, [router]);
  return null;
}
