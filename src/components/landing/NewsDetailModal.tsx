"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertCircle,
  AlertTriangle,
  Calendar,
  Check,
  Construction,
  Droplets,
  ExternalLink,
  FileText,
  HeartPulse,
  Landmark,
  MapPin,
  Megaphone,
  CalendarClock,
  Share2,
  X,
} from "lucide-react";
import {
  CATEGORY_BADGE_STYLES,
  CATEGORY_LABELS,
  getLocalizedAnnouncementText,
  NEWS_SIDEBAR_COPY,
  type AnnouncementCategory,
  type MunicipalAnnouncement,
} from "@/lib/announcements";
import type { LangCode } from "@/lib/i18n";

interface NewsDetailModalProps {
  announcement: MunicipalAnnouncement | null;
  lang: LangCode;
  formatDate: (iso: string, lang: LangCode) => string;
  onClose: () => void;
}

function renderCategoryIcon(category: AnnouncementCategory) {
  const cls = "w-4 h-4 shrink-0";
  switch (category) {
    case "IMPORTANT_NOTICES":
      return <AlertTriangle className={cls} aria-hidden="true" />;
    case "WATER_SUPPLY":
      return <Droplets className={cls} aria-hidden="true" />;
    case "ROAD_INFRASTRUCTURE":
      return <Construction className={cls} aria-hidden="true" />;
    case "HEALTH_SANITATION":
      return <HeartPulse className={cls} aria-hidden="true" />;
    case "GOVERNMENT_SCHEMES":
      return <Landmark className={cls} aria-hidden="true" />;
    case "UPCOMING_EVENTS":
      return <CalendarClock className={cls} aria-hidden="true" />;
    case "PUBLIC_ANNOUNCEMENTS":
    default:
      return <Megaphone className={cls} aria-hidden="true" />;
  }
}

export function NewsDetailModal({
  announcement,
  lang,
  formatDate,
  onClose,
}: NewsDetailModalProps) {
  const [renderedItem, setRenderedItem] = useState<MunicipalAnnouncement | null>(
    announcement
  );
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);
  const [mounted, setMounted] = useState(false);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const copy = NEWS_SIDEBAR_COPY[lang];

  useEffect(() => {
    setMounted(true);
  }, []);

  // Coordinate smooth 280ms enter and exit transitions
  useEffect(() => {
    if (announcement) {
      setRenderedItem(announcement);
      setCopied(false);
      const raf = window.requestAnimationFrame(() => {
        setVisible(true);
      });
      const focusTimer = window.setTimeout(() => {
        closeBtnRef.current?.focus();
      }, 60);
      return () => {
        window.cancelAnimationFrame(raf);
        window.clearTimeout(focusTimer);
      };
    } else if (renderedItem) {
      setVisible(false);
      const exitTimer = window.setTimeout(() => {
        setRenderedItem(null);
      }, 280);
      return () => window.clearTimeout(exitTimer);
    }
  }, [announcement, renderedItem]);

  // Capture Escape key before the sidebar listener so only the modal closes
  useEffect(() => {
    if (!announcement) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        e.preventDefault();
        onClose();
      }
    }

    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [announcement, onClose]);

  if (!mounted || !renderedItem) return null;

  const title = getLocalizedAnnouncementText(renderedItem.title, lang);
  const description = getLocalizedAnnouncementText(renderedItem.description, lang);
  const affectedAreas = renderedItem.affectedAreas
    ? getLocalizedAnnouncementText(renderedItem.affectedAreas, lang)
    : null;
  const additionalInfo = renderedItem.additionalInfo
    ? getLocalizedAnnouncementText(renderedItem.additionalInfo, lang)
    : null;
  const isUrgent = renderedItem.priority === "urgent";
  const isImportant = renderedItem.priority === "important";

  const handleShare = async () => {
    const shareText = `${title}\n\n${description}\n\n— ${copy.headerSubtitle}`;
    const shareUrl = renderedItem.sourceUrl || window.location.href;

    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title,
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {
        // User cancelled or share unsupported; fall back to clipboard
      }
    }

    try {
      await navigator.clipboard.writeText(`${title}\n${description}\n${shareUrl}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nmc-news-detail-title"
    >
      {/* Backdrop Overlay */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 bg-[#15110E]/45 backdrop-blur-[3px] transition-opacity duration-300 ease-out motion-reduce:transition-none ${
          visible ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* Centered Modal Card */}
      <div
        className={`relative z-10 w-full max-w-[700px] max-h-[85vh] rounded-[18px] bg-[#FFFCF7] text-[#25221F] border border-[#E6D9C9] shadow-[0_24px_60px_rgba(21,17,14,0.28)] flex flex-col overflow-hidden transition-all duration-300 ease-out motion-reduce:transition-none ${
          visible
            ? "opacity-100 scale-100 translate-y-0"
            : "opacity-0 scale-[0.94] translate-y-2.5"
        }`}
      >
        {/* Modal Header */}
        <header className="shrink-0 px-5 sm:px-6 py-4 bg-[#FDF8F3] border-b border-[#E6D9C9] flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold border ${CATEGORY_BADGE_STYLES[renderedItem.category]}`}
            >
              {renderCategoryIcon(renderedItem.category)}
              <span>{CATEGORY_LABELS[renderedItem.category][lang]}</span>
            </span>

            {isUrgent ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-100 text-rose-800 border border-rose-200 text-xs font-semibold">
                <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{copy.urgentBadge}</span>
              </span>
            ) : isImportant ? (
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#C65325]/10 text-[#C65325] text-xs font-semibold">
                <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{copy.importantBadge}</span>
              </span>
            ) : (
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-white border border-[#E6D9C9] text-[#5D5650] text-xs font-medium">
                {copy.normalBadge}
              </span>
            )}

            <span
              className={`inline-flex items-center px-2 py-1 rounded-lg text-[11px] font-medium border ${
                renderedItem.isSample
                  ? "bg-[#FBF4EB] text-[#6B615A] border-[#EADBC8]"
                  : "bg-[#ECF6F0] text-[#1E6748] border-[#C3E2D1]"
              }`}
            >
              {renderedItem.isSample ? copy.sampleBadge : copy.officialBadge}
            </span>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label={copy.closeModal}
            className="w-8 h-8 rounded-lg border border-[#E6D9C9] bg-white hover:bg-[#F7ECDF] text-[#25221F] flex items-center justify-center shrink-0 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C65325]"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        {/* Scrollable Modal Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-5 sm:px-6 py-5 space-y-4">
          <h2
            id="nmc-news-detail-title"
            className="font-serif text-[20px] sm:text-[23px] font-bold leading-[1.3] text-[#25221F]"
          >
            {title}
          </h2>

          <div className="rounded-xl bg-white border border-[#E6D9C9] p-4 sm:p-5">
            <p className="text-[14px] sm:text-[15px] leading-[1.7] text-[#3E3833] whitespace-pre-line">
              {description}
            </p>
          </div>

          {affectedAreas && (
            <div className="rounded-xl bg-[#FDF8F3] border border-[#EADBC8] p-3.5 sm:p-4 flex items-start gap-2.5">
              <MapPin className="w-4 h-4 text-[#C65325] shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#6B615A]">
                  {copy.affectedAreasLabel}
                </p>
                <p className="text-[13.5px] text-[#25221F] mt-0.5">{affectedAreas}</p>
              </div>
            </div>
          )}

          {additionalInfo && (
            <div className="rounded-xl bg-[#FDF8F3] border border-[#EADBC8] p-3.5 sm:p-4 space-y-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#6B615A]">
                {copy.additionalInfoLabel}
              </p>
              <p className="text-[13.5px] leading-[1.6] text-[#25221F] whitespace-pre-line">
                {additionalInfo}
              </p>
            </div>
          )}

          {renderedItem.attachmentUrl && (
            <div className="rounded-xl bg-white border border-[#E6D9C9] p-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#25221F]">
                <FileText className="w-4 h-4 text-[#C65325]" aria-hidden="true" />
                <span>{copy.attachmentLabel}</span>
              </div>
              <a
                href={renderedItem.attachmentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[#C65325] hover:underline"
              >
                <span>{copy.officialSourceLink}</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <footer className="shrink-0 px-5 sm:px-6 py-3.5 bg-[#FDF8F3] border-t border-[#E6D9C9] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#6B615A]">
            <span className="inline-flex items-center gap-1.5">
              <Calendar className="w-3.5 h-3.5 text-[#C65325]" aria-hidden="true" />
              <span>
                {copy.publishedLabel}: {formatDate(renderedItem.publishedAt, lang)}
              </span>
            </span>
            {renderedItem.expiresAt && (
              <span>
                {copy.expiresLabel}: {formatDate(renderedItem.expiresAt, lang)}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => void handleShare()}
              className="h-9 px-3.5 rounded-lg border border-[#E6D9C9] bg-white hover:bg-[#F7ECDF] text-[#25221F] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span className="text-emerald-700">{copy.copiedNotice}</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5 text-[#C65325]" aria-hidden="true" />
                  <span>{copy.shareNotice}</span>
                </>
              )}
            </button>

            {renderedItem.sourceUrl && (
              <a
                href={renderedItem.sourceUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="h-9 px-3.5 rounded-lg border border-[#173B5E]/20 bg-[#173B5E] hover:bg-[#102D49] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
              >
                <span>{copy.visitOfficialSource}</span>
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            )}

            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg bg-[#C65325] hover:bg-[#AE451B] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              {copy.closeModal}
            </button>
          </div>
        </footer>
      </div>
    </div>,
    document.body
  );
}
