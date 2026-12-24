"use client";

import React, { useState } from "react";
import { Check, CheckCircle2, Copy, FilePlus2, Search, Share2 } from "lucide-react";
import { StatusBadge } from "@/components/Badges";
import { TrackQrCode, buildTrackUrl } from "@/components/citizen/TrackQrCode";
import type { UI_COPY } from "@/lib/i18n";

type CopyType = (typeof UI_COPY)["en"];

interface SubmissionReceiptCardProps {
  t: CopyType;
  receipt: {
    grievanceId: string;
    status: string;
    incidentId: string | null;
    traceId?: string | null;
  };
  onTrackCase: (grievanceId: string) => void;
  onSubmitAnother: () => void;
}

export function SubmissionReceiptCard({
  t,
  receipt,
  onTrackCase,
  onSubmitAnother,
}: SubmissionReceiptCardProps) {
  const [copied, setCopied] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);

  async function handleCopyId() {
    try {
      await navigator.clipboard.writeText(receipt.grievanceId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(buildTrackUrl(receipt.grievanceId));
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <div className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] shadow-sm overflow-hidden animate-fade-slide-up">
      <div className="bg-[#C24A18] px-6 py-5 text-white flex items-start gap-3.5">
        <div className="w-11 h-11 rounded-md bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-6 h-6 text-white" aria-hidden="true" />
        </div>
        <div>
          <h2 className="font-serif text-lg sm:text-xl font-bold leading-snug">{t.receiptTitle}</h2>
          <p className="text-xs sm:text-sm text-white/90 mt-0.5">{t.receiptSubtitle}</p>
        </div>
      </div>

      <div className="p-6 space-y-5 bg-[#FDF8F3]">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="bg-[#FFFDFB] rounded-lg p-4 border border-[#E9DDD0]">
            <div className="text-xs font-medium text-[#6B615A]">{t.grievanceIdLabel}</div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="text-lg font-bold text-[#C24A18] tracking-tight font-mono">
                {receipt.grievanceId}
              </span>
              <button
                type="button"
                onClick={handleCopyId}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-[#FBF4EC] hover:bg-[#F7ECDF] border border-[#E9DDD0] text-[11px] font-semibold text-[#15110E] transition-colors cursor-pointer"
                title={t.copyIdBtn}
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-[#2F6B4F]" aria-hidden="true" />
                    <span>{t.copiedIdBtn}</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    <span>{t.copyIdBtn}</span>
                  </>
                )}
              </button>
            </div>
          </div>

          <div className="bg-[#FFFDFB] rounded-lg p-4 border border-[#E9DDD0]">
            <div className="text-xs font-medium text-[#6B615A]">{t.statusLabel}</div>
            <div className="mt-1.5">
              <StatusBadge status={receipt.status} />
            </div>
          </div>

          <div className="bg-[#FFFDFB] rounded-lg p-4 border border-[#E9DDD0]">
            <div className="text-xs font-medium text-[#6B615A]">{t.incidentGroupLabel}</div>
            <div className="text-sm font-bold text-[#15110E] mt-1.5">
              {receipt.incidentId ?? "Standalone Case"}
            </div>
            {receipt.traceId && (
              <div className="text-[11px] text-[#6B615A] mt-1 font-mono truncate">
                {t.traceIdLabel}: {receipt.traceId}
              </div>
            )}
          </div>
        </div>

        <div className="bg-[#FFFDFB] rounded-lg p-4 border border-[#E9DDD0] flex items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-bold uppercase tracking-wider text-[#C24A18]">
              Scan to Track Live Progress
            </div>
            <p className="text-xs text-[#6B615A]">
              Save or scan this QR code to open live status tracking for {receipt.grievanceId} anytime.
            </p>
            <button
              type="button"
              onClick={handleCopyLink}
              className="mt-1 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-[#FBF4EC] hover:bg-[#F7ECDF] border border-[#E9DDD0] text-xs font-semibold text-[#C24A18] transition-colors cursor-pointer"
            >
              {linkCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#2F6B4F]" aria-hidden="true" />
                  <span>Track Link Copied</span>
                </>
              ) : (
                <>
                  <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy Direct Track Link</span>
                </>
              )}
            </button>
          </div>
          <TrackQrCode grievanceId={receipt.grievanceId} size={88} className="shrink-0" />
        </div>

        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            onClick={() => onTrackCase(receipt.grievanceId)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-sm font-semibold shadow-2xs transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>
              {t.trackBtn}: {receipt.grievanceId}
            </span>
          </button>

          <button
            type="button"
            onClick={onSubmitAnother}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#FFFDFB] border border-[#E9DDD0] text-[#15110E] text-sm font-semibold hover:bg-[#FBF4EC] transition-colors cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" aria-hidden="true" />
            <span>{t.submitAnotherBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
