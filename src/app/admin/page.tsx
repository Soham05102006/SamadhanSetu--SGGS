"use client";

import React, { useCallback, useEffect, useState } from "react";
import { AdminOverview } from "@/components/AdminOverview";
import { useAdminContext } from "@/components/admin/AdminContext";
import type { AdminAnalyticsPayload } from "@/lib/admin-service";

export default function AdminOverviewPage() {
  const { session, showToast } = useAdminContext();
  const [rangeMonths, setRangeMonths] = useState<"6" | "12" | "all">("12");
  const [analytics, setAnalytics] = useState<AdminAnalyticsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    if (session?.role !== "ADMIN") return;
    setError(null);
    try {
      const res = await fetch(`/api/admin/analytics?rangeMonths=${rangeMonths}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Failed to load executive analytics.");
        showToast("err", data.error ?? "Failed to load executive analytics.");
      } else {
        setAnalytics(data);
      }
    } catch {
      setError("Network error loading executive overview.");
    } finally {
      setLoading(false);
    }
  }, [session?.role, rangeMonths, showToast]);

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  if (loading && !analytics) {
    return (
      <div className="bg-white rounded-lg border border-slate-200 p-8 text-center text-sm text-[#64748B]">
        Loading Executive Overview from PostgreSQL...
      </div>
    );
  }

  if (error && !analytics) {
    return (
      <div className="bg-rose-50 rounded-lg border border-rose-200 p-5 text-xs text-rose-900">
        {error}
      </div>
    );
  }

  if (!analytics) return null;

  return (
    <AdminOverview
      analytics={analytics}
      rangeMonths={rangeMonths}
      onChangeRange={setRangeMonths}
      onRefresh={loadAnalytics}
    />
  );
}
