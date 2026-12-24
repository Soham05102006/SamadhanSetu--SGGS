"use client";

import React, { useEffect, useState } from "react";
import {
  CheckCircle2,
  Clock,
  FileImage,
  FileText,
  ImageOff,
  Maximize2,
  X,
  XCircle,
} from "lucide-react";
import type { StaffTaskEvidenceRecord } from "@/lib/types";

const REVIEW_BADGE: Record<string, string> = {
  APPROVED: "bg-[#E3EFE6] text-[#2F6B4F] border-[#CBE0D1]",
  RETURNED: "bg-rose-50 text-rose-800 border-rose-200",
  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
};

const FEEDBACK_BOX: Record<string, string> = {
  APPROVED:
    "bg-[#E3EFE6]/70 dark:bg-emerald-950/40 border-[#CBE0D1] dark:border-emerald-800 text-[#2F6B4F] dark:text-emerald-300",
  RETURNED:
    "bg-rose-50/80 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-800 dark:text-rose-300",
  PENDING:
    "bg-amber-50/80 dark:bg-amber-950/40 border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300",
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
  const [tinyPlaceholderIds, setTinyPlaceholderIds] = useState<Record<string, boolean>>({});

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
      <div className="rounded-xl border border-dashed border-[#E9DDD0] dark:border-slate-700 bg-[#FDF8F3] dark:bg-slate-800/50 p-3 text-xs text-[#6B615A] dark:text-slate-400 text-center">
        {emptyLabel}
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {evidence.map((ev) => {
          const isImage = Boolean(ev.file_name && ev.mime_type?.startsWith("image/"));
          const hasFile = Boolean(ev.file_name && ev.storage_path);
          const url = `/api/field-staff/evidence/${encodeURIComponent(ev.evidence_id)}`;
          const isBroken = Boolean(brokenIds[ev.evidence_id]);
          const isTinySeed =
            Boolean(tinyPlaceholderIds[ev.evidence_id]) ||
            (isImage && ev.size_bytes > 0 && ev.size_bytes < 256);

          return (
            <div
              key={ev.evidence_id}
              className="rounded-xl border border-[#E9DDD0] dark:border-slate-700 bg-[#FFFDFB] dark:bg-slate-900 p-3 space-y-2 flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-mono font-bold text-[#15110E] dark:text-slate-100">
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

                {hasFile && isImage && !isBroken && !isTinySeed && (
                  <button
                    type="button"
                    onClick={() => setPreviewItem(ev)}
                    className="group relative block w-full h-36 rounded-lg overflow-hidden border border-[#E9DDD0] bg-[#FDF8F3] cursor-pointer"
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={ev.work_performed || ev.file_name || "Task evidence"}
                      loading="lazy"
                      onLoad={(e) => {
                        const img = e.currentTarget;
                        if (img.naturalWidth <= 4 && img.naturalHeight <= 4) {
                          setTinyPlaceholderIds((prev) => ({ ...prev, [ev.evidence_id]: true }));
                        }
                      }}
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

                {hasFile && isImage && isTinySeed && !isBroken && (
                  <button
                    type="button"
                    onClick={() => setPreviewItem(ev)}
                    className="w-full rounded-lg border border-[#E9DDD0] dark:border-slate-700 bg-[#FDF8F3] dark:bg-slate-800/70 px-3 py-2.5 flex items-center justify-between gap-2 text-left hover:border-[#C24A18]/50 transition cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="w-7 h-7 rounded-md bg-[#FCEEE5] text-[#C24A18] flex items-center justify-center shrink-0">
                        <FileImage className="w-3.5 h-3.5" />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-xs font-semibold text-[#15110E] dark:text-slate-100 truncate">
                          {ev.file_name}
                        </span>
                        <span className="block text-[10px] text-[#6B615A] dark:text-slate-400">
                          Attached image file ({ev.size_bytes} B sample)
                        </span>
                      </span>
                    </span>
                    <span className="text-[10px] font-semibold text-[#C24A18] shrink-0">
                      Preview
                    </span>
                  </button>
                )}

                {hasFile && isImage && isBroken && (
                  <div className="h-20 rounded-lg border border-dashed border-rose-200 bg-rose-50/60 flex flex-col items-center justify-center text-[11px] text-rose-700 gap-1">
                    <ImageOff className="w-4 h-4" />
                    <span>Image unavailable ({ev.file_name})</span>
                  </div>
                )}

                {hasFile && !isImage && (
                  <a
                    href={url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center gap-2 rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] px-2.5 py-2 text-xs font-semibold text-[#15110E] hover:bg-[#F7ECDF]"
                  >
                    <FileText className="w-4 h-4 text-[#C24A18] shrink-0" />
                    <span className="truncate">{ev.file_name}</span>
                  </a>
                )}

                {!hasFile && (
                  <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-[#FDF8F3] dark:bg-slate-800 border border-[#E9DDD0] dark:border-slate-700 text-[10px] font-medium text-[#6B615A] dark:text-slate-400">
                    <FileText className="w-3 h-3 text-[#2F6B4F]" />
                    <span>Text-only completion report</span>
                  </div>
                )}

                <p className="text-xs font-semibold text-[#15110E] dark:text-slate-100">
                  {ev.completion_status} • {ev.work_performed}
                </p>
                {ev.completion_notes && (
                  <p className="text-[11px] text-[#4A423B] dark:text-slate-400">
                    {ev.completion_notes}
                  </p>
                )}
                {ev.incomplete_reason && (
                  <p className="text-[11px] text-amber-800 font-medium">
                    Incomplete Reason: {ev.incomplete_reason}
                  </p>
                )}
                {ev.reviewer_comment && (
                  <p
                    className={`text-[11px] font-medium rounded-lg border px-2.5 py-1.5 ${
                      FEEDBACK_BOX[ev.review_status] ?? FEEDBACK_BOX.PENDING
                    }`}
                  >
                    <strong>Officer Feedback:</strong> {ev.reviewer_comment}
                  </p>
                )}
              </div>

              <div className="text-[10px] text-[#6B615A] pt-1.5 border-t border-[#EFE5DA] dark:border-slate-800">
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
            className="relative max-w-3xl w-full bg-[#FFFDFB] dark:bg-slate-900 rounded-2xl overflow-hidden shadow-2xl border border-[#E9DDD0] dark:border-slate-700"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-4 py-3 border-b border-[#E9DDD0] dark:border-slate-800">
              <div className="min-w-0">
                <p className="text-xs font-mono font-bold text-[#15110E] dark:text-white">
                  {previewItem.evidence_id} • {previewItem.file_name}
                </p>
                <p className="text-[11px] text-[#6B615A] dark:text-slate-400 truncate">
                  {previewItem.work_performed}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                className="p-1.5 rounded-lg hover:bg-[#F7ECDF] dark:hover:bg-slate-800 text-[#15110E] dark:text-white cursor-pointer"
                aria-label="Close preview"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="bg-[#FDF8F3] dark:bg-slate-950 flex items-center justify-center max-h-[75vh] overflow-auto p-6">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/field-staff/evidence/${encodeURIComponent(previewItem.evidence_id)}`}
                alt={previewItem.work_performed || "Evidence preview"}
                className="max-h-[70vh] w-auto object-contain rounded border border-[#E9DDD0]"
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
