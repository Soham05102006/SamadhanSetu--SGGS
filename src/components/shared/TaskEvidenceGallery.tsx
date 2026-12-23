"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Clock, FileText, ImageOff, Maximize2, X, XCircle } from "lucide-react";
import type { StaffTaskEvidenceRecord } from "@/lib/types";

const REVIEW_BADGE: Record<string, string> = {
  APPROVED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  RETURNED: "bg-rose-50 text-rose-800 border-rose-200",
  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
};

export function TaskEvidenceGallery({
  evidence,
  emptyLabel = "No evidence photos submitted yet.",
}: {
  evidence: StaffTaskEvidenceRecord[];
  emptyLabel?: string;
}) {
  const [previewItem, setPreviewItem] = useState<StaffTaskEvidenceRecord | null>(null);
  const [brokenIds, setBrokenIds] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!previewItem) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPreviewItem(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewItem]);

  if (!evidence || evidence.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-[#E2E8F0] dark:border-slate-700 bg-[#F8FAFC] dark:bg-slate-800/50 p-3 text-xs text-[#64748B] dark:text-slate-400 text-center">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {evidence.map((ev) => {
          const isImage = Boolean(ev.file_name && ev.mime_type?.startsWith("image/"));
          const hasFile = Boolean(ev.file_name && ev.storage_path);
          const url = `/api/field-staff/evidence/${encodeURIComponent(ev.evidence_id)}`;
          const isBroken = Boolean(brokenIds[ev.evidence_id]);

          return (
            <div
              key={ev.evidence_id}
              className="rounded-xl border border-[#E2E8F0] dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 space-y-2 flex flex-col justify-between"
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-bold text-[#142B49] dark:text-slate-100">
                    {ev.evidence_id}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border inline-flex items-center gap-1 ${
                      REVIEW_BADGE[ev.review_status] ?? REVIEW_BADGE.PENDING
                    }`}
                  >
                    {ev.review_status === "APPROVED" ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : ev.review_status === "RETURNED" ? (
                      <XCircle className="w-3 h-3" />
                    ) : (
                      <Clock className="w-3 h-3" />
                    )}
                    {ev.review_status}
                  </span>
                </div>

                {hasFile && isImage && !isBroken && (
                  <button
                    type="button"
                    onClick={() => setPreviewItem(ev)}
                    className="group relative block w-full h-36 rounded-lg overflow-hidden border border-[#E2E8F0] bg-[#F8FAFC] cursor-pointer"
                  >
                    <img
                      src={url}
                      alt={ev.work_performed || ev.file_name || "Task evidence"}
                      loading="lazy"
                      onError={() =>
                        setBrokenIds((prev) => ({ ...prev, [ev.evidence_id]: true }))
                      }
                      className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform"
                    />
                    <span className="absolute bottom-2 right-2 px-2 py-1 rounded bg-black/65 text-white text-[10px] font-semibold inline-flex items-center gap-1">
                      <Maximize2 className="w-3 h-3" /> Preview
                    </span>
                  </button>
                )}

                {hasFile && isImage && isBroken && (
                  <div className="h-24 rounded-lg border border-dashed border-rose-200 bg-rose-50/60 flex flex-col items-center justify-center text-[11px] text-rose-700 gap-1">
                    <ImageOff className="w-4 h-4" />
                    <span>Image unavailable ({ev.file_name})</span>
                  </div>
                )}

                {hasFile && !isImage && (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2 text-xs font-semibold text-[#142B49] hover:bg-[#F1F5F9]"
                  >
                    <FileText className="w-4 h-4 text-[#C24A18] shrink-0" />
                    <span className="truncate">{ev.file_name}</span>
                  </a>
                )}

                <p className="text-xs font-semibold text-[#0F172A] dark:text-slate-100">
                  {ev.completion_status} • {ev.work_performed}
                </p>
                {ev.completion_notes && (
                  <p className="text-[11px] text-[#475569] dark:text-slate-400">{ev.completion_notes}</p>
                )}
                {ev.incomplete_reason && (
                  <p className="text-[11px] text-amber-800 font-medium">
                    Incomplete Reason: {ev.incomplete_reason}
                  </p>
                )}
                {ev.reviewer_comment && (
                  <p className="text-[11px] text-rose-700 font-medium">
                    Officer Feedback: {ev.reviewer_comment}
                  </p>
                )}
              </div>

              <div className="text-[10px] text-[#64748B] pt-1 border-t border-[#F1F5F9]">
                Submitted: {ev.created_at.slice(0, 16).replace("T", " ")}
              </div>
            </div>
          );
        })}
      </div>

      {/* Full-Size Image Lightbox */}
      {previewItem && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Evidence image preview"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="relative max-w-3xl w-full bg-white rounded-2xl overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#E2E8F0]">
              <div className="min-w-0">
                <p className="text-xs font-mono font-bold text-[#142B49]">
                  {previewItem.evidence_id} • {previewItem.file_name}
                </p>
                <p className="text-[11px] text-[#64748B] truncate">
                  {previewItem.work_performed}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-700"
                aria-label="Close preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-slate-950 flex items-center justify-center max-h-[75vh] overflow-auto p-2">
              <img
                src={`/api/field-staff/evidence/${encodeURIComponent(previewItem.evidence_id)}`}
                alt={previewItem.work_performed || "Evidence preview"}
                className="max-h-[70vh] w-auto object-contain rounded"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
