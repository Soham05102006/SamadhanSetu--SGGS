"use client";

import React, { useState } from "react";
import { Check, CheckCircle2, Copy, FilePlus2, Search } from "lucide-react";
import { StatusBadge } from "@/components/Badges";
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

  async function handleCopyId() {
    try {
      await navigator.clipboard.writeText(receipt.grievanceId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable
    }
  }

  return (
    <div className="bg-white rounded-xl border border-[#E2E8F0] shadow-sm overflow-hidden animate-fade-slide-up">
      <div className="bg-[#142B49] px-6 py-5 text-white flex items-start gap-3.5">
        <div className="w-11 h-11 rounded-xl bg-[#0D9488]/20 border border-[#0D9488]/40 flex items-center justify-center shrink-0">
          <CheckCircle2 className="w-6 h-6 text-[#0D9488]" aria-hidden="true" />
        </div>
        <div>
          <h2 className="text-lg sm:text-xl font-bold leading-snug">{t.receiptTitle}</h2>
          <p className="text-xs sm:text-sm text-slate-300 mt-0.5">{t.receiptSubtitle}</p>
        </div>
      </div>

      <div className="p-6 space-y-5 bg-[#F8FAFC]">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div className="bg-white rounded-xl p-4 border border-[#E2E8F0]">
            <div className="text-xs font-medium text-[#64748B]">{t.grievanceIdLabel}</div>
            <div className="mt-1 flex items-center justify-between gap-2">
              <span className="text-lg font-bold text-[#142B49] tracking-tight font-mono">
                {receipt.grievanceId}
              </span>
              <button
                type="button"
                onClick={handleCopyId}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-slate-50 hover:bg-slate-100 border border-[#E2E8F0] text-[11px] font-semibold text-[#172B4D] transition-colors cursor-pointer"
                title={t.copyIdBtn}
              >
                {copied ? (
                  <>
                    <Check className="w-3 h-3 text-[#0D9488]" aria-hidden="true" />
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

          <div className="bg-white rounded-xl p-4 border border-[#E2E8F0]">
            <div className="text-xs font-medium text-[#64748B]">{t.statusLabel}</div>
            <div className="mt-1.5">
              <StatusBadge status={receipt.status} />
            </div>
          </div>

          <div className="bg-white rounded-xl p-4 border border-[#E2E8F0]">
            <div className="text-xs font-medium text-[#64748B]">{t.incidentGroupLabel}</div>
            <div className="text-sm font-bold text-[#172B4D] mt-1.5">
              {receipt.incidentId ?? "Standalone Case"}
            </div>
            {receipt.traceId && (
              <div className="text-[11px] text-[#64748B] mt-1 font-mono truncate">
                {t.traceIdLabel}: {receipt.traceId}
              </div>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-3 pt-1">
          <button
            type="button"
            onClick={() => onTrackCase(receipt.grievanceId)}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#142B49] hover:bg-[#1D3B63] text-white text-sm font-semibold shadow-[0_1px_2px_rgba(20,43,73,0.04)] transition-colors cursor-pointer"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>
              {t.trackBtn}: {receipt.grievanceId}
            </span>
          </button>

          <button
            type="button"
            onClick={onSubmitAnother}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white border border-[#E2E8F0] text-[#172B4D] text-sm font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
          >
            <FilePlus2 className="w-4 h-4" aria-hidden="true" />
            <span>{t.submitAnotherBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
