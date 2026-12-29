"use client";

import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  Loader2,
  LogIn,
  Megaphone,
  Upload,
  X,
} from "lucide-react";
import {
  SUGGESTION_CATEGORIES,
  type SuggestionCategory,
  type UpdateSuggestionRecord,
} from "@/lib/announcements";
import type { LangCode } from "@/lib/i18n";

interface SuggestUpdateModalProps {
  open: boolean;
  lang: LangCode;
  isAuthenticated: boolean;
  onClose: () => void;
  onSubmitted?: (suggestion: UpdateSuggestionRecord | null) => void;
}

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

export function SuggestUpdateModal({
  open,
  lang,
  isAuthenticated,
  onClose,
  onSubmitted,
}: SuggestUpdateModalProps) {
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(false);
  const [mounted, setMounted] = useState(false);

  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<SuggestionCategory>("WATER_SUPPLY");
  const [affectedLocation, setAffectedLocation] = useState("");
  const [description, setDescription] = useState("");
  const [expectedDate, setExpectedDate] = useState("");
  const [expectedEndDate, setExpectedEndDate] = useState("");
  const [informationSource, setInformationSource] = useState("");
  const [additionalRemarks, setAdditionalRemarks] = useState("");
  const [contactInfo, setContactInfo] = useState("");
  const [attachment, setAttachment] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successRecord, setSuccessRecord] = useState<UpdateSuggestionRecord | null>(null);

  const closeBtnRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (open) {
      setRendered(true);
      setError(null);
      const raf = window.requestAnimationFrame(() => setVisible(true));
      const t = window.setTimeout(() => closeBtnRef.current?.focus(), 60);
      return () => {
        window.cancelAnimationFrame(raf);
        window.clearTimeout(t);
      };
    } else if (rendered) {
      setVisible(false);
      const t = window.setTimeout(() => {
        setRendered(false);
        setSuccessRecord(null);
      }, 280);
      return () => window.clearTimeout(t);
    }
  }, [open, rendered]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.stopImmediatePropagation();
        e.preventDefault();
        onClose();
      }
    }
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [open, onClose]);

  if (!mounted || !rendered) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setError(null);
    if (!file) {
      setAttachment(null);
      return;
    }
    if (!ALLOWED_TYPES.has(file.type)) {
      setError("Only JPG, PNG, WebP images and PDF documents are allowed.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("Attachment size must not exceed 5 MB.");
      e.target.value = "";
      return;
    }
    setAttachment(file);
  };

  const resetForm = () => {
    setTitle("");
    setCategory("WATER_SUPPLY");
    setAffectedLocation("");
    setDescription("");
    setExpectedDate("");
    setExpectedEndDate("");
    setInformationSource("");
    setAdditionalRemarks("");
    setContactInfo("");
    setAttachment(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (title.trim().length < 5) {
      setError("Please enter an update title (at least 5 characters).");
      return;
    }
    if (affectedLocation.trim().length < 2) {
      setError("Please specify the affected location or area.");
      return;
    }
    if (description.trim().length < 10) {
      setError("Please provide a detailed description (at least 10 characters).");
      return;
    }

    setSubmitting(true);
    try {
      const formData = new FormData();
      formData.append("title", title.trim());
      formData.append("category", category);
      formData.append("affectedLocation", affectedLocation.trim());
      formData.append("description", description.trim());
      if (expectedDate) formData.append("expectedDate", expectedDate);
      if (expectedEndDate) formData.append("expectedEndDate", expectedEndDate);
      if (informationSource.trim()) {
        formData.append("informationSource", informationSource.trim());
      }
      if (additionalRemarks.trim()) {
        formData.append("additionalRemarks", additionalRemarks.trim());
      }
      if (contactInfo.trim()) formData.append("contactInfo", contactInfo.trim());
      if (attachment) formData.append("attachment", attachment);

      const res = await fetch("/api/announcement-suggestions", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to submit update suggestion.");
      }

      const created = (data.suggestion ?? null) as UpdateSuggestionRecord | null;
      setSuccessRecord(created);
      resetForm();
      onSubmitted?.(created);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to submit update suggestion."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="nmc-suggest-modal-title"
    >
      {/* Backdrop */}
      <div
        aria-hidden="true"
        onClick={onClose}
        className={`fixed inset-0 bg-[#15110E]/45 backdrop-blur-[3px] transition-opacity duration-300 ease-out motion-reduce:transition-none ${
          visible ? "opacity-100" : "opacity-0"
        }`}
      />

      {/* Modal Container */}
      <div
        className={`relative z-10 w-full max-w-[700px] max-h-[88vh] rounded-[18px] bg-[#FFFCF7] text-[#25221F] border border-[#E6D9C9] shadow-[0_24px_60px_rgba(21,17,14,0.28)] flex flex-col overflow-hidden transition-all duration-300 ease-out motion-reduce:transition-none ${
          visible
            ? "opacity-100 scale-100 translate-y-0"
            : "opacity-0 scale-[0.94] translate-y-2.5"
        }`}
      >
        {/* Header */}
        <header className="shrink-0 px-5 sm:px-6 py-4 bg-[#FDF8F3] border-b border-[#E6D9C9] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FCEEE5] border border-[#F0C8B6] text-[#C65325] flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="nmc-suggest-modal-title"
                className="font-serif text-[18px] sm:text-[20px] font-bold text-[#25221F] truncate"
              >
                Suggest a District Update
              </h2>
              <p className="text-[11.5px] text-[#6B615A] truncate">
                Nanded Municipal Corporation • Subject to Admin Verification
              </p>
            </div>
          </div>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close suggestion form"
            className="w-8 h-8 rounded-lg border border-[#E6D9C9] bg-white hover:bg-[#F7ECDF] text-[#25221F] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </header>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6">
          {!isAuthenticated ? (
            <div className="py-8 px-4 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-[#FCEEE5] text-[#C65325] flex items-center justify-center mx-auto">
                <LogIn className="w-5 h-5" aria-hidden="true" />
              </div>
              <div className="space-y-1.5 max-w-md mx-auto">
                <h3 className="text-base font-bold text-[#25221F]">
                  Sign In Required to Suggest an Update
                </h3>
                <p className="text-xs text-[#6B615A] leading-relaxed">
                  To prevent spam and track administrative review status, please sign in
                  with your citizen account before submitting a district update suggestion.
                </p>
              </div>
              <div className="flex items-center justify-center gap-3 pt-1">
                <Link
                  href="/login"
                  className="h-10 px-5 rounded-xl bg-[#C65325] hover:bg-[#AE451B] text-white text-xs font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <LogIn className="w-4 h-4" aria-hidden="true" />
                  <span>Go to Login</span>
                </Link>
                <button
                  type="button"
                  onClick={onClose}
                  className="h-10 px-4 rounded-xl border border-[#E6D9C9] bg-white hover:bg-[#F7ECDF] text-xs font-semibold text-[#25221F] cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : successRecord ? (
            <div className="py-6 px-4 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-[#ECF6F0] border border-[#C3E2D1] text-[#1E6748] flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-2 max-w-lg mx-auto">
                <h3 className="font-serif text-lg font-bold text-[#25221F]">
                  Your update suggestion has been submitted successfully!
                </h3>
                <p className="text-[13px] text-[#5D5650] leading-relaxed">
                  Your suggestion is currently under administrative review. Once verified and
                  approved, it may be published in the Latest Updates section.
                </p>
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#FDF8F3] border border-[#E6D9C9] text-xs font-mono text-[#25221F]">
                  <span>Suggestion ID:</span>
                  <strong className="text-[#C65325]">{successRecord.suggestionId}</strong>
                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10.5px] font-sans font-semibold">
                    PENDING
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setSuccessRecord(null)}
                  className="h-9 px-4 rounded-lg border border-[#E6D9C9] bg-white hover:bg-[#F7ECDF] text-xs font-semibold text-[#25221F] cursor-pointer"
                >
                  Submit Another Suggestion
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-5 rounded-lg bg-[#C65325] hover:bg-[#AE451B] text-white text-xs font-semibold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
              {error && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-800 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#25221F] mb-1">
                  1. Update / Announcement Title *
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g., Scheduled Water Supply Maintenance in CIDCO Nanded"
                  className="w-full h-9 px-3 rounded-lg bg-white border border-[#E6D9C9] text-xs text-[#25221F] focus:outline-none focus:border-[#C65325] focus:ring-2 focus:ring-[#C65325]/15"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#25221F] mb-1">
                    2. Category *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as SuggestionCategory)}
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#E6D9C9] text-xs text-[#25221F] focus:outline-none focus:border-[#C65325]"
                  >
                    {SUGGESTION_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.label[lang] || c.label.en}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#25221F] mb-1">
                    3. Affected Location / Area *
                  </label>
                  <input
                    type="text"
                    required
                    value={affectedLocation}
                    onChange={(e) => setAffectedLocation(e.target.value)}
                    placeholder="e.g., Vazirabad, Ward 12, Nanded"
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#E6D9C9] text-xs text-[#25221F] focus:outline-none focus:border-[#C65325]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#25221F] mb-1">
                  4. Detailed Description *
                </label>
                <textarea
                  required
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe the civic activity, timings, impacted citizens, and important details..."
                  className="w-full p-3 rounded-lg bg-white border border-[#E6D9C9] text-xs text-[#25221F] focus:outline-none focus:border-[#C65325] focus:ring-2 focus:ring-[#C65325]/15"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#25221F] mb-1">
                    5. Expected Date of Activity
                  </label>
                  <input
                    type="date"
                    value={expectedDate}
                    onChange={(e) => setExpectedDate(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#E6D9C9] text-xs text-[#25221F] focus:outline-none focus:border-[#C65325]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#25221F] mb-1">
                    6. Expected End Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={expectedEndDate}
                    onChange={(e) => setExpectedEndDate(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#E6D9C9] text-xs text-[#25221F] focus:outline-none focus:border-[#C65325]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#25221F] mb-1">
                    7. Information Source
                  </label>
                  <input
                    type="text"
                    value={informationSource}
                    onChange={(e) => setInformationSource(e.target.value)}
                    placeholder="e.g., Ward Office Notice, Local Circular"
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#E6D9C9] text-xs text-[#25221F] focus:outline-none focus:border-[#C65325]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#25221F] mb-1">
                    10. Contact Information (Optional)
                  </label>
                  <input
                    type="text"
                    value={contactInfo}
                    onChange={(e) => setContactInfo(e.target.value)}
                    placeholder="Phone or email for admin follow-up"
                    className="w-full h-9 px-3 rounded-lg bg-white border border-[#E6D9C9] text-xs text-[#25221F] focus:outline-none focus:border-[#C65325]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#25221F] mb-1">
                  8. Supporting Image or Document (JPG, PNG, WebP, PDF • Max 5 MB)
                </label>
                <label className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-white border border-dashed border-[#D8C5B0] hover:border-[#C65325] cursor-pointer transition-colors">
                  <span className="inline-flex items-center gap-2 text-xs text-[#5D5650] truncate">
                    {attachment ? (
                      <>
                        <FileText className="w-4 h-4 text-[#C65325] shrink-0" />
                        <span className="truncate font-medium text-[#25221F]">
                          {attachment.name} ({Math.round(attachment.size / 1024)} KB)
                        </span>
                      </>
                    ) : (
                      <>
                        <Upload className="w-4 h-4 text-[#C65325] shrink-0" />
                        <span>Click to upload circular image or PDF</span>
                      </>
                    )}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                </label>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#25221F] mb-1">
                  9. Additional Remarks
                </label>
                <textarea
                  rows={2}
                  value={additionalRemarks}
                  onChange={(e) => setAdditionalRemarks(e.target.value)}
                  placeholder="Any helpful instructions or notes for citizens/admin..."
                  className="w-full p-2.5 rounded-lg bg-white border border-[#E6D9C9] text-xs text-[#25221F] focus:outline-none focus:border-[#C65325]"
                />
              </div>

              <div className="pt-3 border-t border-[#E6D9C9] flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={onClose}
                  className="h-9 px-4 rounded-lg border border-[#E6D9C9] bg-white hover:bg-[#F7ECDF] text-xs font-semibold text-[#25221F] cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-9 px-5 rounded-lg bg-[#C65325] hover:bg-[#AE451B] text-white text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Submit Suggestion for Review</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
