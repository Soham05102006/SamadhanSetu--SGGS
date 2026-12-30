"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  ChevronRight,
  Clock,
  Megaphone,
  Newspaper,
  Search,
  Send,
  X,
} from "lucide-react";
import { AnimatedBackground } from "@/components/core/animated-background";
import { NewsDetailModal } from "@/components/landing/NewsDetailModal";
import { SuggestUpdateModal } from "@/components/landing/SuggestUpdateModal";
import {
  ANNOUNCEMENT_CATEGORIES,
  CATEGORY_BADGE_STYLES,
  CATEGORY_LABELS,
  getLocalizedAnnouncementText,
  getSuggestionCategoryLabel,
  isAnnouncementActive,
  NEWS_SIDEBAR_COPY,
  SAMPLE_MUNICIPAL_ANNOUNCEMENTS,
  sortAnnouncementsByDate,
  type AnnouncementCategory,
  type MunicipalAnnouncement,
  type UpdateSuggestionRecord,
} from "@/lib/announcements";
import { formatLocalizedNumber, toLocalizedDigits, type LangCode } from "@/lib/i18n";

interface LatestUpdatesSidebarProps {
  lang: LangCode;
  /** Optional external feed from future admin/API integration */
  announcements?: MunicipalAnnouncement[];
  isAuthenticated?: boolean;
}

const MONTHS_SHORT: Record<LangCode, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  hi: ["जन", "फ़र", "मार्च", "अप्रैल", "मई", "जून", "जुल", "अग", "सित", "अक्टू", "नव", "दिस"],
  mr: ["जाने", "फेब्रु", "मार्च", "एप्रिल", "मे", "जून", "जुलै", "ऑग", "सप्टें", "ऑक्टो", "नोव्हें", "डिसें"],
};

function formatAnnouncementDate(isoString: string, lang: LangCode): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return toLocalizedDigits(isoString, lang);
  const day = toLocalizedDigits(String(date.getUTCDate()).padStart(2, "0"), lang);
  const month = MONTHS_SHORT[lang][date.getUTCMonth()] ?? MONTHS_SHORT.en[date.getUTCMonth()];
  const year = toLocalizedDigits(date.getUTCFullYear(), lang);
  return `${day} ${month} ${year}`;
}

export function LatestUpdatesSidebar({
  lang,
  announcements = SAMPLE_MUNICIPAL_ANNOUNCEMENTS,
  isAuthenticated = false,
}: LatestUpdatesSidebarProps) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<AnnouncementCategory | "ALL">("ALL");
  const [showAll, setShowAll] = useState(false);
  const [selectedAnnouncement, setSelectedAnnouncement] =
    useState<MunicipalAnnouncement | null>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [showMySuggestions, setShowMySuggestions] = useState(false);
  const [mySuggestions, setMySuggestions] = useState<UpdateSuggestionRecord[]>([]);
  const [loadingMySuggestions, setLoadingMySuggestions] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);
  const [referenceDate, setReferenceDate] = useState<Date | null>(null);

  const loadMySuggestions = useCallback(async () => {
    if (!isAuthenticated) return;
    setLoadingMySuggestions(true);
    try {
      const res = await fetch("/api/announcement-suggestions/my", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setMySuggestions(data.suggestions ?? []);
      }
    } catch {
      // Ignore transient errors
    } finally {
      setLoadingMySuggestions(false);
    }
  }, [isAuthenticated]);

  useEffect(() => {
    if (open && isAuthenticated) {
      void loadMySuggestions();
    }
  }, [open, isAuthenticated, loadMySuggestions]);

  const handleReplySubmit = async (suggestionId: string) => {
    const text = (replyDrafts[suggestionId] ?? "").trim();
    if (text.length < 3) return;
    setReplyBusyId(suggestionId);
    try {
      const res = await fetch("/api/announcement-suggestions/my", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ suggestionId, responseText: text }),
      });
      if (res.ok) {
        setReplyDrafts((prev) => ({ ...prev, [suggestionId]: "" }));
        await loadMySuggestions();
      }
    } finally {
      setReplyBusyId(null);
    }
  };

  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const copy = NEWS_SIDEBAR_COPY[lang];

  useEffect(() => {
    setReferenceDate(new Date());
  }, []);

  // Lock body scroll and manage Escape key + focus when drawer opens
  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const focusTimer = window.setTimeout(() => {
      closeButtonRef.current?.focus();
    }, 50);

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
      triggerRef.current?.focus();
    };
  }, [open]);

  const activeAnnouncements = useMemo(() => {
    const ref = referenceDate ?? new Date("2026-12-29T00:00:00Z");
    const active = announcements.filter((item) => isAnnouncementActive(item, ref));
    return sortAnnouncementsByDate(active);
  }, [announcements, referenceDate]);

  const filteredAnnouncements = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeAnnouncements.filter((item) => {
      if (selectedCategory !== "ALL" && item.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const localizedTitle = getLocalizedAnnouncementText(item.title, lang).toLowerCase();
      const englishTitle = getLocalizedAnnouncementText(item.title, "en").toLowerCase();
      return localizedTitle.includes(q) || englishTitle.includes(q);
    });
  }, [activeAnnouncements, selectedCategory, searchQuery, lang]);

  const INITIAL_VISIBLE_COUNT = 4;
  const visibleAnnouncements = showAll
    ? filteredAnnouncements
    : filteredAnnouncements.slice(0, INITIAL_VISIBLE_COUNT);
  const hasMoreToShow = filteredAnnouncements.length > INITIAL_VISIBLE_COUNT;

  const handleResetFilters = () => {
    setSearchQuery("");
    setSelectedCategory("ALL");
    setShowAll(false);
  };

  return (
    <>
      {/* FLOATING RIGHT-EDGE TRIGGER BUTTON */}
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen(true)}
        aria-expanded={open}
        aria-controls="nmc-latest-updates-drawer"
        aria-label={`${copy.triggerLabel} (${toLocalizedDigits(activeAnnouncements.length, lang)} ${copy.activeCountSuffix})`}
        className="fixed z-40 top-[72px] sm:top-[76px] right-0 max-w-[calc(100vw-16px)] group inline-flex items-center gap-1.5 sm:gap-2.5 rounded-r-none rounded-l-2xl bg-[#C65325] hover:bg-[#AE451B] text-[#FFFCF7] pl-2.5 pr-2.5 sm:pl-4 sm:pr-3.5 py-2 sm:py-3 shadow-[0_10px_28px_rgba(198,83,37,0.34)] border border-r-0 border-[#D96B3D]/50 transition-all duration-200 hover:-translate-x-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C65325] focus-visible:ring-offset-2"
      >
        <span className="relative flex items-center justify-center shrink-0">
          <Newspaper className="w-4 h-4 sm:w-[18px] sm:h-[18px] shrink-0" aria-hidden="true" />
          {activeAnnouncements.length > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-[#FFE2C6] ring-2 ring-[#C65325] animate-pulse"
            />
          )}
        </span>
        <span className="text-[11px] sm:text-[13px] font-semibold tracking-wide whitespace-nowrap truncate">
          {copy.triggerLabel}
        </span>
        {activeAnnouncements.length > 0 && (
          <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#FFFCF7]/20 text-[#FFFCF7] text-[11px] font-bold">
            {toLocalizedDigits(activeAnnouncements.length, lang)}
          </span>
        )}
      </button>

      {/* BACKDROP OVERLAY */}
      <div
        aria-hidden="true"
        onClick={() => setOpen(false)}
        className={`fixed inset-0 z-50 bg-[#25221F]/35 backdrop-blur-[2px] transition-opacity duration-300 ${
          open ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      />

      {/* COLLAPSIBLE RIGHT-SIDE DRAWER */}
      <aside
        id="nmc-latest-updates-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nmc-updates-drawer-title"
        aria-hidden={!open}
        inert={!open}
        className={`fixed top-0 right-0 z-50 h-dvh w-[min(92vw,360px)] sm:w-[360px] lg:w-[400px] lg:max-w-[400px] bg-[#FFFCF7] text-[#25221F] border-l border-[#E6D9C9] shadow-[-12px_0_38px_rgba(37,34,31,0.16)] flex flex-col transition-transform duration-300 ease-out ${
          open ? "translate-x-0 pointer-events-auto" : "translate-x-full pointer-events-none"
        }`}
      >
        {/* SIDEBAR HEADER */}
        <header className="shrink-0 px-5 pt-5 pb-4 bg-[#FFFCF7] border-b border-[#E6D9C9]">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-3 min-w-0">
              <div className="w-10 h-10 rounded-xl bg-[#FDF0EA] border border-[#F0C8B6] text-[#C65325] flex items-center justify-center shrink-0 mt-0.5">
                <Newspaper className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <h2
                    id="nmc-updates-drawer-title"
                    className="font-serif text-[19px] font-bold tracking-[0.03em] text-[#25221F] leading-tight"
                  >
                    {copy.headerTitle}
                  </h2>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#C65325] text-[#FFFCF7] text-[11px] font-semibold">
                    {toLocalizedDigits(activeAnnouncements.length, lang)} {copy.activeCountSuffix}
                  </span>
                </div>
                <p className="text-[12.5px] font-medium text-[#6B615A] mt-0.5 truncate">
                  {copy.headerSubtitle}
                </p>
              </div>
            </div>

            <button
              ref={closeButtonRef}
              type="button"
              onClick={() => setOpen(false)}
              aria-label={copy.closeLabel}
              className="w-8 h-8 rounded-lg border border-[#E6D9C9] bg-white hover:bg-[#F7ECDF] text-[#25221F] flex items-center justify-center shrink-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C65325]"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Citizen Action Bar: Suggest an Update + My Suggestions */}
          <div className="mt-3.5 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSuggestOpen(true)}
              className="flex-1 h-9 px-3 rounded-xl bg-[#FDF0EA] hover:bg-[#FCE2D5] border border-[#E8BFA9] text-[#A63D12] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-all duration-200 hover:-translate-y-0.5 shadow-2xs cursor-pointer"
            >
              <Megaphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{copy.suggestUpdateBtn}</span>
            </button>

            {isAuthenticated && (
              <button
                type="button"
                onClick={() => setShowMySuggestions((v) => !v)}
                className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 ${
                  showMySuggestions
                    ? "bg-[#C65325] text-white border-[#C65325]"
                    : "bg-white hover:bg-[#F7ECDF] text-[#25221F] border-[#E6D9C9]"
                }`}
              >
                <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{copy.mySuggestionsBtn}</span>
                {mySuggestions.length > 0 && (
                  <span
                    className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                      showMySuggestions
                        ? "bg-white/25 text-white"
                        : "bg-[#FCEEE5] text-[#C65325]"
                    }`}
                  >
                    {formatLocalizedNumber(mySuggestions.length, lang)}
                  </span>
                )}
              </button>
            )}
          </div>

          {/* Search by Title */}
          <div className="mt-3 relative">
            <Search
              className="w-4 h-4 text-[#78838D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={copy.searchPlaceholder}
              aria-label={copy.searchPlaceholder}
              className="w-full h-9 pl-9 pr-8 rounded-lg bg-white border border-[#E6D9C9] text-[13px] text-[#25221F] placeholder:text-[#78838D] focus:outline-none focus:border-[#C65325] focus:ring-2 focus:ring-[#C65325]/15 transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label={copy.clearSearch}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#78838D] hover:text-[#25221F] p-0.5 rounded"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>

          {/* Category Filter Pills */}
          <div
            role="tablist"
            aria-label="Announcement categories"
            className="mt-3 flex items-center overflow-x-auto pb-1 no-scrollbar"
          >
            <AnimatedBackground
              value={selectedCategory}
              onValueChange={(id) => {
                if (id) setSelectedCategory(id as AnnouncementCategory | "ALL");
              }}
              className="rounded-full bg-[#C65325] shadow-sm"
              transition={{ type: "spring", bounce: 0.2, duration: 0.3 }}
            >
              <button
                type="button"
                role="tab"
                data-id="ALL"
                aria-selected={selectedCategory === "ALL"}
                className={`px-3 py-1 rounded-full text-[11.5px] font-medium whitespace-nowrap transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C65325] ${
                  selectedCategory === "ALL"
                    ? "text-white"
                    : "text-[#4A423B] hover:text-[#C65325]"
                }`}
              >
                {copy.allCategories}
              </button>
              {ANNOUNCEMENT_CATEGORIES.map((category) => {
                const active = selectedCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    role="tab"
                    data-id={category}
                    aria-selected={active}
                    className={`px-3 py-1 rounded-full text-[11.5px] font-medium whitespace-nowrap transition-colors duration-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C65325] ${
                      active
                        ? "text-white"
                        : "text-[#4A423B] hover:text-[#C65325]"
                    }`}
                  >
                    {CATEGORY_LABELS[category][lang]}
                  </button>
                );
              })}
            </AnimatedBackground>
          </div>
        </header>

        {/* ANNOUNCEMENT LIST OR MY SUGGESTIONS */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
          {showMySuggestions && isAuthenticated ? (
            loadingMySuggestions ? (
              <div className="py-10 text-center text-xs text-[#6B615A]">
                Loading your submitted suggestions...
              </div>
            ) : mySuggestions.length === 0 ? (
              <div className="py-10 px-4 text-center rounded-xl bg-white border border-[#E6D9C9] space-y-2">
                <Megaphone className="w-6 h-6 text-[#C65325] mx-auto" />
                <p className="text-xs font-semibold text-[#25221F]">
                  No update suggestions submitted yet
                </p>
                <p className="text-[11.5px] text-[#6B615A]">
                  Click &ldquo;{copy.suggestUpdateBtn}&rdquo; above to share a verified district update.
                </p>
              </div>
            ) : (
              mySuggestions.map((sug) => {
                const statusColors: Record<string, string> = {
                  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
                  MORE_INFO_REQUESTED: "bg-sky-50 text-sky-800 border-sky-200",
                  APPROVED: "bg-emerald-50 text-emerald-700 border-emerald-200",
                  REJECTED: "bg-rose-50 text-rose-700 border-rose-200",
                };
                return (
                  <div
                    key={sug.suggestionId}
                    className="rounded-xl bg-white border border-[#E6D9C9] p-4 space-y-2 shadow-2xs"
                  >
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[10.5px] font-mono text-[#6B615A]">
                        {sug.suggestionId}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${
                          statusColors[sug.status] ?? statusColors.PENDING
                        }`}
                      >
                        {sug.status.replace(/_/g, " ")}
                      </span>
                    </div>
                    <h3 className="text-[13.5px] font-semibold text-[#25221F]">{sug.title}</h3>
                    <p className="text-[11.5px] text-[#6B615A]">
                      {getSuggestionCategoryLabel(sug.category, lang)} • {sug.affectedLocation}
                    </p>
                    {sug.status === "REJECTED" && sug.rejectionReason && (
                      <div className="rounded-lg bg-rose-50 border border-rose-200 p-2.5 text-[11.5px] text-rose-800">
                        <strong>Rejection Reason:</strong> {sug.rejectionReason}
                      </div>
                    )}
                    {sug.status === "MORE_INFO_REQUESTED" && sug.adminInfoRequest && (
                      <div className="rounded-lg bg-sky-50 border border-sky-200 p-2.5 space-y-2">
                        <p className="text-[11.5px] text-sky-900">
                          <strong>Admin Requested Info:</strong> {sug.adminInfoRequest}
                        </p>
                        <div className="flex gap-1.5">
                          <input
                            type="text"
                            value={replyDrafts[sug.suggestionId] ?? ""}
                            onChange={(e) =>
                              setReplyDrafts((prev) => ({
                                ...prev,
                                [sug.suggestionId]: e.target.value,
                              }))
                            }
                            placeholder="Enter additional details..."
                            className="flex-1 h-8 px-2.5 rounded-lg border border-sky-200 bg-white text-[11.5px]"
                          />
                          <button
                            type="button"
                            disabled={replyBusyId === sug.suggestionId}
                            onClick={() => void handleReplySubmit(sug.suggestionId)}
                            className="h-8 px-2.5 rounded-lg bg-[#C65325] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Send className="w-3 h-3" />
                            <span>Send</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )
          ) : visibleAnnouncements.length === 0 ? (
            <div className="py-12 px-4 text-center rounded-xl bg-white border border-[#E6D9C9]">
              <div className="w-11 h-11 rounded-full bg-[#FBF4EB] text-[#C65325] flex items-center justify-center mx-auto mb-3">
                <Newspaper className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="text-[14px] font-semibold text-[#25221F]">{copy.emptyTitle}</p>
              <p className="text-[12.5px] text-[#6B615A] mt-1 leading-relaxed">
                {copy.emptyDescription}
              </p>
              {(searchQuery || selectedCategory !== "ALL") && (
                <button
                  type="button"
                  onClick={handleResetFilters}
                  className="mt-4 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#C65325] hover:bg-[#AE451B] text-white text-[12px] font-medium transition-colors"
                >
                  {copy.resetFilters}
                </button>
              )}
            </div>
          ) : (
            visibleAnnouncements.map((item) => {
              const title = getLocalizedAnnouncementText(item.title, lang);
              const description = getLocalizedAnnouncementText(item.description, lang);
              const isUrgent = item.priority === "urgent";
              const isImportant = item.priority === "important";

              return (
                <article
                  key={item.id}
                  onClick={() => setSelectedAnnouncement(item)}
                  className={`group rounded-xl bg-white border p-4 shadow-[0_2px_10px_rgba(37,34,31,0.04)] transition-all hover:shadow-[0_6px_20px_rgba(37,34,31,0.09)] hover:-translate-y-0.5 cursor-pointer ${
                    isUrgent
                      ? "border-rose-300 border-l-4 border-l-rose-600"
                      : isImportant
                        ? "border-[#E3B5A1] border-l-4 border-l-[#C65325]"
                        : "border-[#E6D9C9]"
                  }`}
                >
                  {/* Top Badges Row */}
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10.5px] font-semibold border ${CATEGORY_BADGE_STYLES[item.category]}`}
                    >
                      {CATEGORY_LABELS[item.category][lang]}
                    </span>

                    <div className="flex items-center gap-1.5">
                      {isUrgent ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-100 text-rose-800 text-[10.5px] font-semibold">
                          <AlertCircle className="w-3 h-3" aria-hidden="true" />
                          {copy.urgentBadge}
                        </span>
                      ) : isImportant ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#C65325]/10 text-[#C65325] text-[10.5px] font-semibold">
                          <AlertCircle className="w-3 h-3" aria-hidden="true" />
                          {copy.importantBadge}
                        </span>
                      ) : null}
                      <span
                        className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-medium border ${
                          item.isSample
                            ? "bg-[#FBF4EB] text-[#6B615A] border-[#EADBC8]"
                            : "bg-[#ECF6F0] text-[#1E6748] border-[#C3E2D1]"
                        }`}
                      >
                        {item.isSample ? copy.sampleBadge : copy.officialBadge}
                      </span>
                    </div>
                  </div>

                  {/* Title */}
                  <h3 className="mt-2.5 text-[14.5px] font-semibold leading-[1.38] text-[#25221F] group-hover:text-[#C65325] transition-colors">
                    {title}
                  </h3>

                  {/* Description */}
                  <p className="mt-1.5 text-[12.5px] leading-[1.55] text-[#5D5650] line-clamp-3">
                    {description}
                  </p>

                  {/* Dates & Read More Footer */}
                  <div className="mt-3 pt-2.5 border-t border-[#F1E8DC] flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex flex-col gap-0.5 text-[11px] text-[#78838D]">
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3 h-3 shrink-0" aria-hidden="true" />
                        <span>
                          {copy.publishedLabel}: {formatAnnouncementDate(item.publishedAt, lang)}
                        </span>
                      </span>
                      {item.expiresAt && (
                        <span className="text-[10.5px] text-[#8A8078] pl-4">
                          {copy.expiresLabel}: {formatAnnouncementDate(item.expiresAt, lang)}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedAnnouncement(item);
                      }}
                      className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-[#C65325] hover:text-[#A63D12] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C65325] rounded px-1.5 py-0.5 cursor-pointer"
                    >
                      <span>{copy.readMore}</span>
                      <ChevronRight
                        className="w-3.5 h-3.5 transition-transform duration-200 group-hover:translate-x-0.5"
                        aria-hidden="true"
                      />
                    </button>
                  </div>
                </article>
              );
            })
          )}
        </div>

        {/* DRAWER FOOTER: VIEW ALL UPDATES */}
        {hasMoreToShow && (
          <footer className="shrink-0 px-5 py-3.5 bg-[#FFFCF7] border-t border-[#E6D9C9]">
            <button
              type="button"
              onClick={() => setShowAll((prev) => !prev)}
              className="w-full h-10 rounded-xl bg-[#C65325] hover:bg-[#AE451B] text-[#FFFCF7] text-[13px] font-semibold shadow-[0_4px_12px_rgba(198,83,37,0.22)] inline-flex items-center justify-center gap-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C65325] focus-visible:ring-offset-2"
            >
              <span>
                {showAll
                  ? copy.showRecentOnly
                  : `${copy.viewAllUpdates} (${formatLocalizedNumber(filteredAnnouncements.length, lang)})`}
              </span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </footer>
        )}
      </aside>

      {/* CENTERED NEWS DETAIL POPUP MODAL (PORTALED TO VIEWPORT) */}
      <NewsDetailModal
        announcement={selectedAnnouncement}
        lang={lang}
        formatDate={formatAnnouncementDate}
        onClose={() => setSelectedAnnouncement(null)}
      />

      {/* CITIZEN SUGGEST AN UPDATE MODAL */}
      <SuggestUpdateModal
        open={suggestOpen}
        lang={lang}
        isAuthenticated={isAuthenticated}
        onClose={() => setSuggestOpen(false)}
        onSubmitted={() => {
          void loadMySuggestions();
        }}
      />
    </>
  );
}
