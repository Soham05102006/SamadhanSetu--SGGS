"use client";

import React from "react";
import { AlertTriangle, X } from "lucide-react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  tone?: "danger" | "warning" | "primary";
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "primary",
  busy = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  const confirmStyles =
    tone === "danger"
      ? "bg-rose-700 hover:bg-rose-800 text-white"
      : tone === "warning"
        ? "bg-amber-700 hover:bg-amber-800 text-white"
        : "bg-[#143d2b] hover:bg-[#1b4d36] text-white";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="w-full max-w-md rounded-2xl bg-white border border-[#cde4d8] p-5 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2 text-[#143d2b]">
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0" />
            <h3 id="confirm-dialog-title" className="font-bold text-base">
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Close dialog"
            className="p-1 rounded-lg text-[#527061] hover:bg-[#f4f9f6]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <p className="text-sm text-[#2f4f3f] leading-relaxed">{description}</p>
        <div className="flex justify-end gap-2.5 pt-2">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className="px-4 py-2 rounded-xl border border-[#cde4d8] bg-white text-xs font-semibold text-[#143d2b] hover:bg-[#f4f9f6] disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            className={`px-4 py-2 rounded-xl text-xs font-semibold transition disabled:opacity-50 ${confirmStyles}`}
          >
            {busy ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

