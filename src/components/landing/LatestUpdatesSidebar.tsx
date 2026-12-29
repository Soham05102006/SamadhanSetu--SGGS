"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  Calendar,
  ChevronRight,
  ExternalLink,
  Newspaper,
  Search,
  X,
} from "lucide-react";
import {
  ANNOUNCEMENT_CATEGORIES,
  CATEGORY_BADGE_STYLES,
  CATEGORY_LABELS,
  getLocalizedAnnouncementText,
  isAnnouncementActive,
  NEWS_SIDEBAR_COPY,
  SAMPLE_MUNICIPAL_ANNOUNCEMENTS,
  sortAnnouncementsByDate,
  type AnnouncementCategory,
  type MunicipalAnnouncement,
} from "@/lib/announcements";
import type { LangCode } from "@/lib/i18n";

interface LatestUpdatesSidebarProps {
  lang: LangCode;
  /** Optional external feed from future admin/API integration */
  announcements?: MunicipalAnnouncement[];
}

const MONTHS_SHORT: Record<LangCode, string[]> = {
  en: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  hi: ["जन", "फ़र", "मार्च", "अप्रैल", "मई", "जून", "जुल", "अग", "सित", "अक्टू", "नव", "दिस"],
  mr: ["जाने", "फेब्रु", "मार्च", "एप्रिल", "मे", "जून", "जुलै", "ऑग", "सप्टें", "ऑक्टो", "नोव्हें", "डिसें"],
};

function formatAnnouncementDate(isoString: string, lang: LangCode): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  const day = String(date.getUTCDate()).padStart(2, "0");
  const month = MONTHS_SHORT[lang][date.getUTCMonth()] ?? MONTHS_SHORT.en[date.getUTCMonth()];
  const year = date.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

export function LatestUpdatesSidebar({
  lang,
  announcements = SAMPLE_MUNICIPAL_ANNOUNCEMENTS,
}: LatestUpdatesSidebarProps) {
  const [open, setOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<AnnouncementCategory | "ALL">("ALL");
  const [showAll, setShowAll] = useState(false);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [referenceDate, setReferenceDate] = useState<Date | null>(null);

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

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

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
        aria-label={`${copy.triggerLabel} (${activeAnnouncements.length} ${copy.activeCountSuffix})`}
        className="fixed z-40 top-[76px] right-0 group inline-flex items-center gap-2 sm:gap-2.5 rounded-r-none rounded-l-2xl bg-[#C65325] hover:bg-[#AE451B] text-[#FFFCF7] pl-3.5 pr-3 sm:pl-4 sm:pr-3.5 py-2.5 sm:py-3 shadow-[0_10px_28px_rgba(198,83,37,0.34)] border border-r-0 border-[#D96B3D]/50 transition-all duration-200 hover:-translate-x-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C65325] focus-visible:ring-offset-2"
      >
        <span className="relative flex items-center justify-center">
          <Newspaper className="w-4 h-4 sm:w-[18px] sm:h-[18px] shrink-0" aria-hidden="true" />
          {activeAnnouncements.length > 0 && (
            <span
              aria-hidden="true"
              className="absolute -top-1 -right-1 w-2 h-2 rounded-full bg-[#FFE2C6] ring-2 ring-[#C65325] animate-pulse"
            />
          )}
        </span>
        <span className="text-[13px] font-semibold tracking-wide whitespace-nowrap">
          {copy.triggerLabel}
        </span>
        {activeAnnouncements.length > 0 && (
          <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full bg-[#FFFCF7]/20 text-[#FFFCF7] text-[11px] font-bold">
            {activeAnnouncements.length}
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
        className={`fixed top-0 right-0 z-50 h-dvh w-[90vw] max-w-[360px] sm:w-[360px] lg:w-[400px] lg:max-w-[400px] bg-[#FFFCF7] text-[#25221F] border-l border-[#E6D9C9] shadow-[-12px_0_38px_rgba(37,34,31,0.16)] flex flex-col transition-transform duration-300 ease-out ${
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
                    {activeAnnouncements.length} {copy.activeCountSuffix}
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
            className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar"
          >
            <button
              type="button"
              role="tab"
              aria-selected={selectedCategory === "ALL"}
              onClick={() => setSelectedCategory("ALL")}
              className={`px-2.5 py-1 rounded-full text-[11.5px] font-medium whitespace-nowrap border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C65325] ${
                selectedCategory === "ALL"
                  ? "bg-[#C65325] text-white border-[#C65325]"
                  : "bg-white text-[#4A423B] border-[#E6D9C9] hover:bg-[#F7ECDF]"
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
                  aria-selected={active}
                  onClick={() => setSelectedCategory(category)}
                  className={`px-2.5 py-1 rounded-full text-[11.5px] font-medium whitespace-nowrap border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C65325] ${
                    active
                      ? "bg-[#C65325] text-white border-[#C65325]"
                      : "bg-white text-[#4A423B] border-[#E6D9C9] hover:bg-[#F7ECDF]"
                  }`}
                >
                  {CATEGORY_LABELS[category][lang]}
                </button>
              );
            })}
          </div>
        </header>

        {/* ANNOUNCEMENT LIST */}
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3.5">
          {visibleAnnouncements.length === 0 ? (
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
              const isImportant = item.priority === "important";
              const isExpanded = Boolean(expandedIds[item.id]);

              return (
                <article
                  key={item.id}
                  className={`rounded-xl bg-white border p-4 shadow-[0_2px_10px_rgba(37,34,31,0.04)] transition-shadow hover:shadow-[0_4px_16px_rgba(37,34,31,0.08)] ${
                    isImportant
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
                      {isImportant && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#C65325]/10 text-[#C65325] text-[10.5px] font-semibold">
                          <AlertCircle className="w-3 h-3" aria-hidden="true" />
                          {copy.importantBadge}
                        </span>
                      )}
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
                  <h3 className="mt-2.5 text-[14.5px] font-semibold leading-[1.38] text-[#25221F]">
                    {title}
                  </h3>

                  {/* Description */}
                  <p
                    className={`mt-1.5 text-[12.5px] leading-[1.55] text-[#5D5650] ${
                      isExpanded ? "" : "line-clamp-3"
                    }`}
                  >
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

                    <div className="flex items-center gap-2">
                      {isExpanded && item.sourceUrl && (
                        <a
                          href={item.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-[#173B5E] hover:underline"
                        >
                          <span>{copy.officialSourceLink}</span>
                          <ExternalLink className="w-3 h-3" aria-hidden="true" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleExpand(item.id)}
                        aria-expanded={isExpanded}
                        className="inline-flex items-center gap-0.5 text-[12px] font-semibold text-[#C65325] hover:text-[#A63D12] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C65325] rounded px-1 py-0.5"
                      >
                        <span>{isExpanded ? copy.showLess : copy.readMore}</span>
                        <ChevronRight
                          className={`w-3.5 h-3.5 transition-transform duration-200 ${
                            isExpanded ? "rotate-90" : ""
                          }`}
                          aria-hidden="true"
                        />
                      </button>
                    </div>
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
                  : `${copy.viewAllUpdates} (${filteredAnnouncements.length})`}
              </span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </footer>
        )}
      </aside>
    </>
  );
}
