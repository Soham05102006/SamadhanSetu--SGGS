"use client";

import React, { useMemo, useState } from "react";
import {
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  FilePlus2,
  FileText,
  Filter,
  Inbox,
  Loader2,
  Search,
  Sparkles,
} from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import type { UI_COPY } from "@/lib/i18n";
import type { GrievanceRecord } from "@/lib/types";

type CopyType = (typeof UI_COPY)["en"];

interface MySubmittedCasesDashboardProps {
  t: CopyType;
  myHistory: {
    items: GrievanceRecord[];
    total: number;
    page: number;
    totalPages: number;
  } | null;
  loading: boolean;
  selectedId: string;
  onSelectCase: (grievanceId: string) => void;
  onPageChange: (page: number) => void;
  onSubmitFirst: () => void;
}

const ITEMS_PER_PAGE = 5;

export function MySubmittedCasesDashboard({
  t,
  myHistory,
  loading,
  selectedId,
  onSelectCase,
  onPageChange,
  onSubmitFirst,
}: MySubmittedCasesDashboardProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [localPage, setLocalPage] = useState(1);

  const items = myHistory?.items ?? [];

  const counts = useMemo(() => {
    let pending = 0;
    let inProgress = 0;
    let resolved = 0;

    for (const item of items) {
      if (["Resolved", "Closed"].includes(item.status)) {
        resolved += 1;
      } else if (
        ["In Progress", "Forwarded to Officer", "Under Operator Review", "Grievance Officer Review", "Reopened", "Disputed"].includes(
          item.status
        )
      ) {
        inProgress += 1;
      } else {
        pending += 1;
      }
    }

    return {
      total: myHistory?.total ?? items.length,
      pending,
      inProgress,
      resolved,
    };
  }, [items, myHistory?.total]);

  const availableStatuses = useMemo(() => {
    const set = new Set<string>();
    for (const item of items) set.add(item.status);
    return Array.from(set).sort();
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = items.filter((item) => {
      if (statusFilter !== "ALL" && item.status !== statusFilter) return false;
      if (!q) return true;
      return (
        item.grievance_id.toLowerCase().includes(q) ||
        item.subcategory.toLowerCase().includes(q) ||
        item.complaint_text.toLowerCase().includes(q) ||
        (item.department_name ?? item.department_id).toLowerCase().includes(q)
      );
    });

    list.sort((a, b) => {
      const da = a.submission_date.localeCompare(b.submission_date);
      if (da !== 0) return sortOrder === "newest" ? -da : da;
      return sortOrder === "newest"
        ? b.grievance_id.localeCompare(a.grievance_id)
        : a.grievance_id.localeCompare(b.grievance_id);
    });
    return list;
  }, [items, searchQuery, statusFilter, sortOrder]);

  const totalLocalPages = Math.max(1, Math.ceil(filteredItems.length / ITEMS_PER_PAGE));
  const safeLocalPage = Math.min(localPage, totalLocalPages);
  const pagedItems = filteredItems.slice(
    (safeLocalPage - 1) * ITEMS_PER_PAGE,
    safeLocalPage * ITEMS_PER_PAGE
  );

  const statCards = [
    {
      label: "Total Complaints",
      value: counts.total,
      icon: FileText,
      tone: "bg-[#f4f9f6] border-[#cde4d8] text-[#143d2b]",
    },
    {
      label: "Pending / Submitted",
      value: counts.pending,
      icon: Clock,
      tone: "bg-sky-50/70 border-sky-200 text-sky-900",
    },
    {
      label: "In Progress / Review",
      value: counts.inProgress,
      icon: Sparkles,
      tone: "bg-amber-50/70 border-amber-200 text-amber-900",
    },
    {
      label: "Resolved / Closed",
      value: counts.resolved,
      icon: CheckCircle2,
      tone: "bg-emerald-50/80 border-emerald-200 text-emerald-900",
    },
  ];

  return (
    <section
      aria-label={t.myCasesTitle}
      className="bg-white rounded-2xl border border-[#cde4d8] p-5 sm:p-6 shadow-sm space-y-5 no-print"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base sm:text-lg font-bold text-[#102a1e]">
            {t.myCasesTitle} ({counts.total})
          </h3>
          <p className="text-xs text-[#527061] mt-0.5">
            Your session complaint history with live status &amp; quick case inspection.
          </p>
        </div>
        {loading && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#143d2b]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            Refreshing...
          </span>
        )}
      </div>

      {/* KPI Summary Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {statCards.map((sc) => {
          const Icon = sc.icon;
          return (
            <div
              key={sc.label}
              className={`rounded-xl border p-3.5 transition-shadow hover:shadow-xs ${sc.tone}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold opacity-80">{sc.label}</span>
                <Icon className="w-4 h-4 opacity-75 shrink-0" aria-hidden="true" />
              </div>
              <div className="text-2xl font-extrabold mt-1 tabular-nums">{sc.value}</div>
            </div>
          );
        })}
      </div>

      {items.length === 0 && !loading ? (
        /* Empty State */
        <div className="rounded-2xl border border-dashed border-[#a3d1ba] bg-[#f8fcfa] px-6 py-10 text-center space-y-3.5">
          <div className="mx-auto w-14 h-14 rounded-2xl bg-[#e8f5ee] border border-[#cde4d8] flex items-center justify-center text-[#143d2b]">
            <Inbox className="w-7 h-7" aria-hidden="true" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h4 className="text-sm sm:text-base font-bold text-[#102a1e]">{t.noCasesMsg}</h4>
            <p className="text-xs text-[#527061]">
              Once you submit a complaint in this session, it will appear here for instant tracking, status updates, and receipt downloads.
            </p>
          </div>
          <button
            type="button"
            onClick={onSubmitFirst}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-xs sm:text-sm font-semibold shadow-sm transition-colors cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" aria-hidden="true" />
            <span>{t.myCasesFirstCta}</span>
          </button>
        </div>
      ) : items.length > 0 ? (
        <>
          {/* Filter / Search / Sort Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-6 relative">
              <Search
                className="w-4 h-4 text-[#527061] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setLocalPage(1);
                }}
                placeholder={t.myCasesFilterPlaceholder}
                aria-label="Filter submitted complaints"
                className="w-full rounded-xl border border-[#cde4d8] bg-[#f8fcfa] pl-10 pr-3 py-2 text-xs text-[#102a1e] focus:bg-white focus:border-[#143d2b] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3 relative">
              <Filter
                className="w-3.5 h-3.5 text-[#527061] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setLocalPage(1);
                }}
                aria-label="Filter by status"
                className="w-full rounded-xl border border-[#cde4d8] bg-[#f8fcfa] pl-8 pr-3 py-2 text-xs font-medium text-[#102a1e] focus:bg-white focus:border-[#143d2b] focus:outline-none"
              >
                <option value="ALL">{t.myCasesAllStatuses}</option>
                {availableStatuses.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-3">
              <select
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value as "newest" | "oldest")}
                aria-label="Sort complaints by date"
                className="w-full rounded-xl border border-[#cde4d8] bg-[#f8fcfa] px-3 py-2 text-xs font-medium text-[#102a1e] focus:bg-white focus:border-[#143d2b] focus:outline-none"
              >
                <option value="newest">{t.myCasesSortNewest}</option>
                <option value="oldest">{t.myCasesSortOldest}</option>
              </select>
            </div>
          </div>

          {pagedItems.length === 0 ? (
            <div className="rounded-xl border border-[#e0efe7] bg-[#f8fcfa] p-6 text-center space-y-2">
              <p className="text-xs text-[#527061]">No submitted cases match your current search or filter.</p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("ALL");
                }}
                className="text-xs font-semibold text-[#143d2b] hover:underline cursor-pointer"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {pagedItems.map((item) => {
                const isSelected = selectedId === item.grievance_id;
                return (
                  <div
                    key={item.grievance_id}
                    className={`rounded-xl border p-4 transition-all duration-150 ${
                      isSelected
                        ? "bg-[#e8f5ee]/60 border-[#143d2b] ring-1 ring-[#143d2b]/15"
                        : "bg-[#f8fcfa] border-[#cde4d8] hover:bg-white hover:border-emerald-400 hover:shadow-xs"
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-xs text-[#143d2b] bg-white px-2 py-0.5 rounded border border-[#cde4d8]">
                            {item.grievance_id}
                          </span>
                          <span className="text-xs sm:text-sm font-bold text-[#102a1e]">
                            {item.subcategory}
                          </span>
                          <PriorityBadge priority={item.priority} />
                          <StatusBadge status={item.status} />
                        </div>
                        <p className="text-xs text-[#2f4f3f] line-clamp-1">{item.complaint_text}</p>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#527061]">
                          <span className="inline-flex items-center gap-1">
                            <Building2 className="w-3 h-3" aria-hidden="true" />
                            {item.department_name ?? item.department_id}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3" aria-hidden="true" />
                            {item.submission_date}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectCase(item.grievance_id)}
                        className="w-full md:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white hover:bg-[#143d2b] text-[#143d2b] hover:text-white border border-[#cde4d8] hover:border-[#143d2b] text-xs font-semibold transition-all shrink-0 cursor-pointer"
                      >
                        <span>View Details</span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Pagination Controls */}
          {(totalLocalPages > 1 || (myHistory && myHistory.totalPages > 1)) && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-1 border-t border-[#eef6f1]">
              <span className="text-[#527061]">
                Showing {pagedItems.length} of {filteredItems.length} case(s) • Page {safeLocalPage} of {totalLocalPages}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safeLocalPage <= 1}
                  onClick={() => setLocalPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-[#cde4d8] bg-[#f4f9f6] hover:bg-[#e8f5ee] font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Prev
                </button>
                <button
                  type="button"
                  disabled={safeLocalPage >= totalLocalPages}
                  onClick={() => setLocalPage((p) => Math.min(totalLocalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-[#cde4d8] bg-[#f4f9f6] hover:bg-[#e8f5ee] font-semibold disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
                {myHistory && myHistory.totalPages > 1 && (
                  <button
                    type="button"
                    disabled={myHistory.page >= myHistory.totalPages || loading}
                    onClick={() => onPageChange(myHistory.page + 1)}
                    className="px-3 py-1.5 rounded-lg border border-[#cde4d8] bg-white hover:bg-[#f4f9f6] font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    Load Server Batch {myHistory.page + 1}
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}

