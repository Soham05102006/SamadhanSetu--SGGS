"use client";

import React, { useMemo, useRef, useState } from "react";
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
import { formatLocalizedNumber, toLocalizedDigits, type UI_COPY } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";
import { scrollElementIntoMobileView } from "@/lib/use-mobile-scroll";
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
  const [lang] = usePortalLang();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [localPage, setLocalPage] = useState(1);
  const listContainerRef = useRef<HTMLDivElement | null>(null);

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
      if (statusFilter === "PENDING_GROUP") {
        if (["Resolved", "Closed", "In Progress", "Forwarded to Officer", "Under Operator Review", "Grievance Officer Review", "Reopened", "Disputed"].includes(item.status)) {
          return false;
        }
      } else if (statusFilter === "IN_PROGRESS_GROUP") {
        if (!["In Progress", "Forwarded to Officer", "Under Operator Review", "Grievance Officer Review", "Reopened", "Disputed"].includes(item.status)) {
          return false;
        }
      } else if (statusFilter === "RESOLVED_GROUP") {
        if (!["Resolved", "Closed"].includes(item.status)) return false;
      } else if (statusFilter !== "ALL" && item.status !== statusFilter) {
        return false;
      }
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
      label: lang === "mr" ? "एकूण तक्रारी" : lang === "hi" ? "कुल शिकायतें" : "Total Complaints",
      value: counts.total,
      filterKey: "ALL",
      icon: FileText,
      tone: "bg-[#FDF8F3] border-[#E9DDD0] text-[#C24A18]",
    },
    {
      label: lang === "mr" ? "प्रलंबित / नोंदवलेले" : lang === "hi" ? "लंबित / दर्ज" : "Pending / Submitted",
      value: counts.pending,
      filterKey: "PENDING_GROUP",
      icon: Clock,
      tone: "bg-[#FCEEE5]/70 border-[#E8D7C3] text-[#C24A18]",
    },
    {
      label: lang === "mr" ? "कार्यवाही सुरू / तपासणीत" : lang === "hi" ? "प्रगति पर / समीक्षा" : "In Progress / Review",
      value: counts.inProgress,
      filterKey: "IN_PROGRESS_GROUP",
      icon: Sparkles,
      tone: "bg-amber-50/70 border-amber-200 text-amber-800",
    },
    {
      label: lang === "mr" ? "निकाली / बंद" : lang === "hi" ? "निवारित / बंद" : "Resolved / Closed",
      value: counts.resolved,
      filterKey: "RESOLVED_GROUP",
      icon: CheckCircle2,
      tone: "bg-[#E3EFE6]/70 border-[#CBE0D1] text-[#2F6B4F]",
    },
  ];

  return (
    <section
      aria-label={t.myCasesTitle}
      className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-5 sm:p-6 shadow-2xs space-y-5 no-print"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-serif text-base sm:text-lg font-bold text-[#15110E]">
            {t.myCasesTitle} ({formatLocalizedNumber(counts.total, lang)})
          </h3>
          <p className="text-xs text-[#6B615A] mt-0.5">
            {lang === "mr"
              ? "तुमच्या खात्यातील तक्रारींचा थेट इतिहास व जलद तपशील तपासणी."
              : lang === "hi"
                ? "लाइव स्थिति और त्वरित जांच के साथ आपकी शिकायतों का इतिहास।"
                : "Your session complaint history with live status & quick case inspection."}
          </p>
        </div>
        {loading && (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#C24A18]">
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            {lang === "mr" ? "ताजे होत आहे..." : lang === "hi" ? "ताज़ा हो रहा है..." : "Refreshing..."}
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {statCards.map((sc) => {
          const Icon = sc.icon;
          return (
            <button
              key={sc.label}
              type="button"
              onClick={() => {
                setStatusFilter(sc.filterKey);
                setLocalPage(1);
                scrollElementIntoMobileView(listContainerRef.current);
              }}
              className={`text-left rounded-lg border p-3.5 transition-colors cursor-pointer min-h-[44px] hover:border-[#C24A18] ${sc.tone}`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-semibold opacity-85">{sc.label}</span>
                <Icon className="w-4 h-4 opacity-80 shrink-0" aria-hidden="true" />
              </div>
              <div className="text-2xl font-bold mt-1 tabular-nums">
                {formatLocalizedNumber(sc.value, lang)}
              </div>
            </button>
          );
        })}
      </div>

      {items.length === 0 && !loading ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-[#FDF8F3] px-6 py-10 text-center space-y-3.5">
          <div className="mx-auto w-12 h-12 rounded-lg bg-[#FFFDFB] border border-[#E9DDD0] flex items-center justify-center text-[#C24A18]">
            <Inbox className="w-6 h-6" aria-hidden="true" />
          </div>
          <div className="space-y-1 max-w-md mx-auto">
            <h4 className="text-sm sm:text-base font-bold text-[#15110E]">{t.noCasesMsg}</h4>
            <p className="text-xs text-[#6B615A]">
              {lang === "mr"
                ? "तक्रार नोंदवल्यानंतर ती थेट ट्रॅकिंग, स्थिती अपडेट व पावती डाउनलोडसाठी येथे दिसेल."
                : lang === "hi"
                  ? "शिकायत दर्ज करने के बाद लाइव ट्रैकिंग और रसीद डाउनलोड के लिए वह यहाँ दिखेगी।"
                  : "Once you submit a complaint in this session, it will appear here for instant tracking, status updates, and receipt downloads."}
            </p>
          </div>
          <button
            type="button"
            onClick={onSubmitFirst}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" aria-hidden="true" />
            <span>{t.myCasesFirstCta}</span>
          </button>
        </div>
      ) : items.length > 0 ? (
        <>
          <div ref={listContainerRef} className="scroll-mt-20 md:scroll-mt-0 grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <div className="sm:col-span-6 relative">
              <Search
                className="w-4 h-4 text-[#6B615A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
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
                className="w-full rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] pl-10 pr-3 py-2 text-xs text-[#15110E] focus:bg-[#FFFDFB] focus:border-[#C24A18] focus:outline-none"
              />
            </div>

            <div className="sm:col-span-3 relative">
              <Filter
                className="w-3.5 h-3.5 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setLocalPage(1);
                }}
                aria-label="Filter by status"
                className="w-full rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] pl-8 pr-3 py-2 text-xs font-medium text-[#15110E] focus:bg-[#FFFDFB] focus:border-[#C24A18] focus:outline-none"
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
                className="w-full rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] px-3 py-2 text-xs font-medium text-[#15110E] focus:bg-[#FFFDFB] focus:border-[#C24A18] focus:outline-none"
              >
                <option value="newest">{t.myCasesSortNewest}</option>
                <option value="oldest">{t.myCasesSortOldest}</option>
              </select>
            </div>
          </div>

          {pagedItems.length === 0 ? (
            <div className="rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] p-6 text-center space-y-2">
              <p className="text-xs text-[#6B615A]">
                {lang === "mr"
                  ? "सध्याच्या शोधाशी जुळणाऱ्या तक्रारी आढळल्या नाहीत."
                  : lang === "hi"
                    ? "वर्तमान खोज या फ़िल्टर से मेल खाने वाला कोई मामला नहीं मिला।"
                    : "No submitted cases match your current search or filter."}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery("");
                  setStatusFilter("ALL");
                }}
                className="text-xs font-semibold text-[#C24A18] hover:underline cursor-pointer"
              >
                {lang === "mr" ? "फिल्टर काढा" : lang === "hi" ? "फ़िल्टर हटाएँ" : "Clear filters"}
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {pagedItems.map((item) => {
                const isSelected = selectedId === item.grievance_id;
                return (
                  <div
                    key={item.grievance_id}
                    className={`rounded-lg border p-4 transition-all ${
                      isSelected
                        ? "bg-[#FCEEE5]/50 border-[#C24A18] ring-1 ring-[#C24A18]/20"
                        : "bg-[#FDF8F3] border-[#E9DDD0] hover:bg-[#FFFDFB] hover:border-slate-300"
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-xs text-[#C24A18] bg-[#FFFDFB] px-2 py-0.5 rounded border border-[#E9DDD0]">
                            {item.grievance_id}
                          </span>
                          <span className="text-xs sm:text-sm font-bold text-[#15110E]">
                            {item.subcategory}
                          </span>
                          <PriorityBadge priority={item.priority} />
                          <StatusBadge status={item.status} />
                        </div>
                        <p className="text-xs text-[#2B2420] line-clamp-1">{item.complaint_text}</p>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#6B615A]">
                          <span className="inline-flex items-center gap-1">
                            <Building2 className="w-3 h-3" aria-hidden="true" />
                            {item.department_name ?? item.department_id}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3 h-3" aria-hidden="true" />
                            {toLocalizedDigits(item.submission_date, lang)}
                          </span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => onSelectCase(item.grievance_id)}
                        className="w-full md:w-auto min-h-[44px] md:min-h-0 inline-flex items-center justify-center gap-1.5 px-4 py-2.5 md:py-2 rounded-lg bg-[#FFFDFB] hover:bg-[#C24A18] text-[#C24A18] hover:text-white border border-[#E9DDD0] hover:border-[#C24A18] text-xs font-semibold transition-all shrink-0 cursor-pointer"
                      >
                        <span>
                          {lang === "mr" ? "तपशील पहा" : lang === "hi" ? "विवरण देखें" : "View Details"}
                        </span>
                        <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {(totalLocalPages > 1 || (myHistory && myHistory.totalPages > 1)) && (
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs pt-2 border-t border-[#EFE5DA]">
              <span className="text-[#6B615A]">
                {lang === "mr"
                  ? `${formatLocalizedNumber(filteredItems.length, lang)} पैकी ${formatLocalizedNumber(pagedItems.length, lang)} प्रकरणे • पान ${formatLocalizedNumber(safeLocalPage, lang)} / ${formatLocalizedNumber(totalLocalPages, lang)}`
                  : lang === "hi"
                    ? `${formatLocalizedNumber(filteredItems.length, lang)} में से ${formatLocalizedNumber(pagedItems.length, lang)} मामले • पृष्ठ ${formatLocalizedNumber(safeLocalPage, lang)} / ${formatLocalizedNumber(totalLocalPages, lang)}`
                    : `Showing ${pagedItems.length} of ${filteredItems.length} case(s) • Page ${safeLocalPage} of ${totalLocalPages}`}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={safeLocalPage <= 1}
                  onClick={() => setLocalPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-[#E9DDD0] bg-[#FFFDFB] hover:bg-[#FBF4EC] font-semibold disabled:opacity-40 cursor-pointer"
                >
                  {lang === "mr" ? "मागील" : lang === "hi" ? "पिछला" : "Prev"}
                </button>
                <button
                  type="button"
                  disabled={safeLocalPage >= totalLocalPages}
                  onClick={() => setLocalPage((p) => Math.min(totalLocalPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-[#E9DDD0] bg-[#FFFDFB] hover:bg-[#FBF4EC] font-semibold disabled:opacity-40 cursor-pointer"
                >
                  {lang === "mr" ? "पुढील" : lang === "hi" ? "अगला" : "Next"}
                </button>
                {myHistory && myHistory.totalPages > 1 && (
                  <button
                    type="button"
                    disabled={myHistory.page >= myHistory.totalPages || loading}
                    onClick={() => onPageChange(myHistory.page + 1)}
                    className="px-3 py-1.5 rounded-lg border border-[#E9DDD0] bg-[#FFFDFB] hover:bg-[#FBF4EC] font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    {lang === "mr"
                      ? `पुढील संच ${formatLocalizedNumber(myHistory.page + 1, lang)} लोड करा`
                      : lang === "hi"
                        ? `अगला बैच ${formatLocalizedNumber(myHistory.page + 1, lang)} लोड करें`
                        : `Load Server Batch ${myHistory.page + 1}`}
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
