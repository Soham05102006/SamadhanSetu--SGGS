"use client";

import React, { useEffect, useState } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  MapPin,
  MessageSquarePlus,
  Newspaper,
  Paperclip,
  User,
  X,
  XCircle,
} from "lucide-react";
import {
  ANNOUNCEMENT_CATEGORIES,
  CATEGORY_LABELS,
  getSuggestionCategoryLabel,
  mapSuggestionToAnnouncementCategory,
  type AnnouncementCategory,
  type AnnouncementPriority,
  type UpdateSuggestionRecord,
} from "@/lib/announcements";

interface SuggestionReviewModalProps {
  suggestion: UpdateSuggestionRecord | null;
  onClose: () => void;
  onActionSuccess: (message: string) => Promise<void> | void;
}

export function SuggestionReviewModal({
  suggestion,
  onClose,
  onActionSuccess,
}: SuggestionReviewModalProps) {
  const [mode, setMode] = useState<"VIEW" | "APPROVE" | "REJECT" | "INFO">("VIEW");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<AnnouncementCategory>("PUBLIC_ANNOUNCEMENTS");
  const [priority, setPriority] = useState<AnnouncementPriority>("important");
  const [publishedAt, setPublishedAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [affectedAreas, setAffectedAreas] = useState("");
  const [additionalInfo, setAdditionalInfo] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [infoRequest, setInfoRequest] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!suggestion) return;
    setMode("VIEW");
    setTitle(suggestion.title);
    setDescription(suggestion.description);
    setCategory(mapSuggestionToAnnouncementCategory(suggestion.category));
    setPriority("important");
    setPublishedAt(
      suggestion.expectedDate || new Date().toISOString().slice(0, 10)
    );
    setExpiresAt(suggestion.expectedEndDate || "");
    setSourceUrl("");
    setAffectedAreas(suggestion.affectedLocation);
    setAdditionalInfo(suggestion.additionalRemarks || "");
    setRejectionReason("");
    setInfoRequest("");
    setError(null);
  }, [suggestion]);

  if (!suggestion) return null;

  const isPending =
    suggestion.status === "PENDING" || suggestion.status === "MORE_INFO_REQUESTED";

  const attachmentUrl = suggestion.hasAttachment
    ? `/api/announcement-suggestions/${encodeURIComponent(suggestion.suggestionId)}/attachment`
    : null;

  const submitReview = async (
    action: "APPROVE_AND_PUBLISH" | "REJECT" | "REQUEST_INFO"
  ) => {
    setError(null);
    if (action === "REJECT" && rejectionReason.trim().length < 3) {
      setError("Please enter a rejection reason.");
      return;
    }
    if (action === "REQUEST_INFO" && infoRequest.trim().length < 3) {
      setError("Please specify what additional information is needed.");
      return;
    }
    if (action === "APPROVE_AND_PUBLISH" && (!title.trim() || !description.trim())) {
      setError("Title and description are required to publish.");
      return;
    }

    setSubmitting(true);
    try {
      const payload =
        action === "APPROVE_AND_PUBLISH"
          ? {
              suggestionId: suggestion.suggestionId,
              action,
              title: title.trim(),
              description: description.trim(),
              category,
              priority,
              publishedAt: publishedAt ? `${publishedAt}T09:00:00+05:30` : undefined,
              expiresAt: expiresAt ? `${expiresAt}T23:59:59+05:30` : null,
              sourceUrl: sourceUrl.trim() || null,
              affectedAreas: affectedAreas.trim() || null,
              additionalInfo: additionalInfo.trim() || null,
            }
          : action === "REJECT"
            ? {
                suggestionId: suggestion.suggestionId,
                action,
                rejectionReason: rejectionReason.trim(),
              }
            : {
                suggestionId: suggestion.suggestionId,
                action,
                infoRequest: infoRequest.trim(),
              };

      const res = await fetch("/api/admin/announcement-suggestions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to process suggestion.");
      }

      const msg =
        action === "APPROVE_AND_PUBLISH"
          ? `Approved & published "${title.trim()}" to Latest Updates.`
          : action === "REJECT"
            ? `Rejected suggestion ${suggestion.suggestionId}.`
            : `Requested more information from ${suggestion.citizenName}.`;

      await onActionSuccess(msg);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to process suggestion.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="bg-[#FFFCF7] rounded-2xl border border-[#E6D9C9] shadow-2xl w-full max-w-2xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-[#FDF8F3] border-b border-[#E6D9C9] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[#FCEEE5] border border-[#F0C8B6] text-[#C65325] flex items-center justify-center shrink-0">
              <Newspaper className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="font-serif text-base font-bold text-[#25221F] truncate">
                Suggestion Details ({suggestion.suggestionId})
              </h2>
              <p className="text-[11px] text-[#6B615A]">
                Submitted by {suggestion.citizenName} • Status:{" "}
                <strong>{suggestion.status.replace(/_/g, " ")}</strong>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg border border-[#E6D9C9] bg-white hover:bg-[#F7ECDF] flex items-center justify-center text-[#25221F] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-5 space-y-4">
          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-medium text-rose-800 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {mode === "VIEW" && (
            <div className="space-y-3.5">
              <div className="bg-white rounded-xl border border-[#E6D9C9] p-4 space-y-2">
                <div className="flex items-center gap-2 flex-wrap text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-[#FDF0EA] text-[#A63D12] font-semibold border border-[#F0C8B6]">
                    {getSuggestionCategoryLabel(suggestion.category, "en")}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#6B615A]">
                    <MapPin className="w-3 h-3 text-[#C65325]" />
                    {suggestion.affectedLocation}
                  </span>
                </div>
                <h3 className="text-base font-bold text-[#25221F]">{suggestion.title}</h3>
                <p className="text-xs leading-relaxed text-[#45515C] whitespace-pre-line">
                  {suggestion.description}
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="bg-white rounded-xl border border-[#E6D9C9] p-3.5 space-y-1">
                  <div className="font-semibold text-[#25221F] flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5 text-[#C65325]" /> Citizen &amp; Contact
                  </div>
                  <p className="text-[#45515C]">{suggestion.citizenName}</p>
                  <p className="text-[11px] text-[#6B615A]">
                    User ID: {suggestion.citizenUserId}
                  </p>
                  {suggestion.contactInfo && (
                    <p className="text-[11px] text-[#45515C]">
                      Contact: {suggestion.contactInfo}
                    </p>
                  )}
                </div>

                <div className="bg-white rounded-xl border border-[#E6D9C9] p-3.5 space-y-1">
                  <div className="font-semibold text-[#25221F] flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#C65325]" /> Timeline &amp; Source
                  </div>
                  <p className="text-[11px] text-[#45515C]">
                    Submitted: {new Date(suggestion.createdAt).toLocaleString()}
                  </p>
                  {suggestion.expectedDate && (
                    <p className="text-[11px] text-[#45515C]">
                      Expected: {suggestion.expectedDate}
                      {suggestion.expectedEndDate ? ` to ${suggestion.expectedEndDate}` : ""}
                    </p>
                  )}
                  {suggestion.informationSource && (
                    <p className="text-[11px] text-[#45515C]">
                      Source: {suggestion.informationSource}
                    </p>
                  )}
                </div>
              </div>

              {suggestion.additionalRemarks && (
                <div className="bg-white rounded-xl border border-[#E6D9C9] p-3.5 text-xs space-y-1">
                  <div className="font-semibold text-[#25221F]">Additional Remarks</div>
                  <p className="text-[#45515C] whitespace-pre-line">
                    {suggestion.additionalRemarks}
                  </p>
                </div>
              )}

              {attachmentUrl && (
                <div className="bg-white rounded-xl border border-[#E6D9C9] p-3.5 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#25221F]">
                      <Paperclip className="w-3.5 h-3.5 text-[#C65325]" />
                      {suggestion.attachmentName || "Supporting Attachment"}
                    </span>
                    <a
                      href={attachmentUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#C65325] hover:underline"
                    >
                      <span>Open File</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                  {suggestion.attachmentMime?.startsWith("image/") ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={attachmentUrl}
                      alt={suggestion.attachmentName || "Supporting attachment"}
                      className="max-h-56 rounded-lg border border-[#E6D9C9] object-contain"
                    />
                  ) : (
                    <div className="flex items-center gap-2 text-xs text-[#6B615A]">
                      <FileText className="w-4 h-4" />
                      <span>PDF document attached — click &ldquo;Open File&rdquo; to inspect.</span>
                    </div>
                  )}
                </div>
              )}

              {suggestion.rejectionReason && (
                <div className="rounded-xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-900">
                  <strong>Rejection Reason:</strong> {suggestion.rejectionReason}
                  {suggestion.reviewedByName && (
                    <div className="text-[11px] text-rose-700 mt-1">
                      Reviewed by {suggestion.reviewedByName}
                    </div>
                  )}
                </div>
              )}

              {suggestion.adminInfoRequest && (
                <div className="rounded-xl bg-sky-50 border border-sky-200 p-3.5 text-xs text-sky-900">
                  <strong>Requested Additional Info:</strong> {suggestion.adminInfoRequest}
                </div>
              )}
            </div>
          )}

          {mode === "APPROVE" && (
            <div className="space-y-3 bg-white rounded-xl border border-[#E6D9C9] p-4">
              <h3 className="text-sm font-bold text-[#25221F]">
                Review &amp; Edit Before Publishing to Latest Updates
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Public Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as AnnouncementCategory)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white"
                  >
                    {ANNOUNCEMENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>
                        {CATEGORY_LABELS[c].en}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Priority</label>
                  <select
                    value={priority}
                    onChange={(e) => setPriority(e.target.value as AnnouncementPriority)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white"
                  >
                    <option value="normal">Normal</option>
                    <option value="important">Important</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Title *</label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Description *</label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-slate-200 text-xs"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Affected Areas</label>
                  <input
                    type="text"
                    value={affectedAreas}
                    onChange={(e) => setAffectedAreas(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Verified Source URL (Optional)
                  </label>
                  <input
                    type="url"
                    value={sourceUrl}
                    onChange={(e) => setSourceUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Publication Date</label>
                  <input
                    type="date"
                    value={publishedAt}
                    onChange={(e) => setPublishedAt(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Validity Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={expiresAt}
                    onChange={(e) => setExpiresAt(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">
                  Additional Instructions (Optional)
                </label>
                <textarea
                  rows={2}
                  value={additionalInfo}
                  onChange={(e) => setAdditionalInfo(e.target.value)}
                  className="w-full p-2.5 rounded-lg border border-slate-200 text-xs"
                />
              </div>
            </div>
          )}

          {mode === "REJECT" && (
            <div className="space-y-3 bg-white rounded-xl border border-rose-200 p-4">
              <h3 className="text-sm font-bold text-rose-900">Reject Update Suggestion</h3>
              <p className="text-xs text-[#45515C]">
                Provide a clear reason. This will be visible to the citizen and stored in Rejected Suggestions.
              </p>
              <textarea
                rows={3}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g., Unverified source or duplicate of existing municipal notice..."
                className="w-full p-3 rounded-lg border border-rose-200 text-xs"
              />
            </div>
          )}

          {mode === "INFO" && (
            <div className="space-y-3 bg-white rounded-xl border border-sky-200 p-4">
              <h3 className="text-sm font-bold text-sky-900">Request More Information</h3>
              <p className="text-xs text-[#45515C]">
                Ask the citizen for missing details or verification before deciding.
              </p>
              <textarea
                rows={3}
                value={infoRequest}
                onChange={(e) => setInfoRequest(e.target.value)}
                placeholder="e.g., Please provide the official circular number or exact ward timings..."
                className="w-full p-3 rounded-lg border border-sky-200 text-xs"
              />
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-[#FDF8F3] border-t border-[#E6D9C9] flex flex-wrap items-center justify-between gap-2">
          {mode !== "VIEW" ? (
            <>
              <button
                type="button"
                onClick={() => setMode("VIEW")}
                disabled={submitting}
                className="h-9 px-3.5 rounded-lg border border-[#E6D9C9] bg-white text-xs font-semibold text-[#25221F] cursor-pointer"
              >
                ← Back to Details
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() =>
                  void submitReview(
                    mode === "APPROVE"
                      ? "APPROVE_AND_PUBLISH"
                      : mode === "REJECT"
                        ? "REJECT"
                        : "REQUEST_INFO"
                  )
                }
                className={`h-9 px-4 rounded-lg text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                  mode === "REJECT"
                    ? "bg-rose-600 hover:bg-rose-700"
                    : mode === "INFO"
                      ? "bg-[#173B5E] hover:bg-[#102D49]"
                      : "bg-[#C65325] hover:bg-[#AE451B]"
                }`}
              >
                {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {mode === "APPROVE"
                    ? "Confirm & Publish Notice"
                    : mode === "REJECT"
                      ? "Confirm Rejection"
                      : "Send Info Request"}
                </span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-3.5 rounded-lg border border-[#E6D9C9] bg-white text-xs font-semibold text-[#25221F] cursor-pointer"
              >
                Close
              </button>

              {isPending && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMode("INFO")}
                    className="h-9 px-3 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-sky-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <MessageSquarePlus className="w-3.5 h-3.5" />
                    <span>Request More Info</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("REJECT")}
                    className="h-9 px-3 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" />
                    <span>Reject</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("APPROVE")}
                    className="h-9 px-4 rounded-lg bg-[#C65325] hover:bg-[#AE451B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approve &amp; Publish</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
