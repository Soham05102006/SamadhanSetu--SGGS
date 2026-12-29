"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Bookmark,
  Bot,
  Calendar,
  CheckCircle2,
  ExternalLink,
  FileSearch,
  Loader2,
  MapPin,
  ShieldAlert,
  Sparkles,
  X,
  XCircle,
} from "lucide-react";
import {
  ANNOUNCEMENT_CATEGORIES,
  CATEGORY_LABELS,
  type AnnouncementCategory,
  type AnnouncementPriority,
} from "@/lib/announcements";
import type { AiDetectedUpdateRecord } from "@/lib/ai-civic-updates-service";

interface AiUpdateDetailsModalProps {
  update: AiDetectedUpdateRecord | null;
  initialMode?: "DETAILS" | "APPROVE" | "REJECT" | "VERIFY";
  onClose: () => void;
  onActionSuccess: (message: string) => Promise<void> | void;
}

const PROGRESS_LABELS: Record<AiDetectedUpdateRecord["progressStage"], string> = {
  REPORTED: "Citizen-Reported Issue",
  ACTION_INITIATED: "Administrative Action Initiated",
  WORK_IN_PROGRESS: "Work In Progress (Official Remarks)",
  PARTIALLY_RESOLVED: "Partially Resolved",
  RESOLVED: "Officially Resolved",
};

export function AiUpdateDetailsModal({
  update,
  initialMode = "APPROVE",
  onClose,
  onActionSuccess,
}: AiUpdateDetailsModalProps) {
  const [mode, setMode] = useState<"DETAILS" | "APPROVE" | "REJECT" | "VERIFY">(initialMode);
  const [showOriginalComplaints, setShowOriginalComplaints] = useState(false);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<AnnouncementCategory>("PUBLIC_ANNOUNCEMENTS");
  const [priority, setPriority] = useState<AnnouncementPriority>("important");
  const [publishedAt, setPublishedAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [affectedAreas, setAffectedAreas] = useState("");
  const [additionalInfo, setAdditionalInfo] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [adminNotes, setAdminNotes] = useState("");
  const [rejectionReason, setRejectionReason] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!update) return;
    setMode(initialMode);
    setShowOriginalComplaints(false);
    setTitle(update.title);
    setDescription(update.suggestedAnnouncement);
    setCategory(update.category);
    setPriority(update.recommendedPriority);
    setPublishedAt(new Date().toISOString().slice(0, 10));
    setExpiresAt("");
    setAffectedAreas(update.affectedLocations);
    setAdditionalInfo("");
    setSourceUrl("");
    setAdminNotes(update.adminNotes ?? "");
    setRejectionReason("");
    setError(null);
  }, [update]);

  if (!update) return null;

  const canAct =
    update.reviewStatus !== "APPROVED" && update.reviewStatus !== "REJECTED";

  const runAction = async (
    action: "APPROVE_AND_PUBLISH" | "REQUEST_VERIFICATION" | "SAVE_DRAFT" | "REJECT"
  ) => {
    setError(null);
    if (action === "REJECT" && rejectionReason.trim().length < 3) {
      setError("Please provide a rejection reason.");
      return;
    }
    if (action === "APPROVE_AND_PUBLISH" && (!title.trim() || !description.trim())) {
      setError("Title and description are required to publish.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/ai-civic-updates", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          aiUpdateId: update.aiUpdateId,
          action,
          title: title.trim(),
          description: description.trim(),
          category,
          priority,
          publishedAt: publishedAt ? `${publishedAt}T09:00:00+05:30` : undefined,
          expiresAt: expiresAt ? `${expiresAt}T23:59:59+05:30` : null,
          affectedAreas: affectedAreas.trim() || null,
          additionalInfo: additionalInfo.trim() || null,
          sourceUrl: sourceUrl.trim() || null,
          adminNotes: adminNotes.trim() || undefined,
          rejectionReason: rejectionReason.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Action failed.");
      }

      const msg =
        action === "APPROVE_AND_PUBLISH"
          ? `Published AI-detected update "${title.trim()}" to Latest Updates.`
          : action === "SAVE_DRAFT"
            ? `Saved "${title.trim()}" as Draft.`
            : action === "REQUEST_VERIFICATION"
              ? `Marked ${update.aiUpdateId} for departmental verification.`
              : `Rejected AI update ${update.aiUpdateId}.`;

      await onActionSuccess(msg);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/45 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5">
      <div className="bg-[#FFFCF7] rounded-2xl border border-[#E6D9C9] shadow-2xl w-full max-w-3xl max-h-[88vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-[#FDF8F3] border-b border-[#E6D9C9] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#FCEEE5] border border-[#F0C8B6] text-[#C65325] flex items-center justify-center shrink-0">
              <Bot className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="font-serif text-base font-bold text-[#25221F] truncate">
                  AI-Detected Civic Issue ({update.aiUpdateId})
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-[#C65325]/10 text-[#C65325] text-[10.5px] font-semibold">
                  {update.confidenceScore}% AI Confidence
                </span>
              </div>
              <p className="text-[11px] text-[#6B615A] truncate">
                {PROGRESS_LABELS[update.progressStage]} • Last Updated:{" "}
                {new Date(update.lastUpdatedAt).toLocaleString()}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-lg border border-[#E6D9C9] bg-white hover:bg-[#F7ECDF] flex items-center justify-center text-[#25221F] cursor-pointer shrink-0"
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

          {mode === "DETAILS" && (
            <div className="space-y-4">
              {/* Summary & Suggested Announcement */}
              <div className="bg-white rounded-xl border border-[#E6D9C9] p-4 space-y-2.5">
                <div className="flex items-center gap-2 flex-wrap text-[11px]">
                  <span className="px-2 py-0.5 rounded bg-[#FDF0EA] text-[#A63D12] font-semibold border border-[#F0C8B6]">
                    {CATEGORY_LABELS[update.category].en}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 font-semibold uppercase">
                    Recommended: {update.recommendedPriority}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[#6B615A]">
                    <MapPin className="w-3 h-3 text-[#C65325]" />
                    {update.affectedLocations}
                  </span>
                </div>

                <h3 className="text-base font-bold text-[#25221F]">{update.title}</h3>
                <p className="text-xs text-[#45515C] leading-relaxed">{update.aiSummary}</p>

                <div className="rounded-lg bg-[#FDF8F3] border border-[#EADBC8] p-3 space-y-1">
                  <div className="text-[11px] font-semibold text-[#A63D12] flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5" /> Suggested Public Announcement
                  </div>
                  <p className="text-xs text-[#25221F] leading-relaxed">
                    {update.suggestedAnnouncement}
                  </p>
                </div>
              </div>

              {/* Status Distribution & Dept Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="bg-white rounded-xl border border-[#E6D9C9] p-3.5 space-y-1.5">
                  <div className="font-semibold text-[#25221F]">
                    Complaint Status Distribution ({update.complaintCount} total)
                  </div>
                  <div className="grid grid-cols-3 gap-2 pt-1 text-center">
                    <div className="rounded-lg bg-amber-50 border border-amber-200 p-2">
                      <div className="text-sm font-bold text-amber-800">
                        {update.statusDistribution.pending}
                      </div>
                      <div className="text-[10px] text-amber-700">Pending</div>
                    </div>
                    <div className="rounded-lg bg-sky-50 border border-sky-200 p-2">
                      <div className="text-sm font-bold text-sky-800">
                        {update.statusDistribution.inProgress}
                      </div>
                      <div className="text-[10px] text-sky-700">In Progress</div>
                    </div>
                    <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2">
                      <div className="text-sm font-bold text-emerald-800">
                        {update.statusDistribution.resolved}
                      </div>
                      <div className="text-[10px] text-emerald-700">Resolved</div>
                    </div>
                  </div>
                </div>

                <div className="bg-white rounded-xl border border-[#E6D9C9] p-3.5 space-y-1">
                  <div className="font-semibold text-[#25221F] flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-[#C65325]" /> Department &amp; AI Reasoning
                  </div>
                  <p className="text-[11px] text-[#45515C]">
                    <strong>Department:</strong> {update.departmentName || update.departmentId || "—"}
                  </p>
                  <p className="text-[11px] text-[#45515C]">
                    <strong>Date Range:</strong> {update.dateRangeStart} to {update.dateRangeEnd}
                  </p>
                  <p className="text-[11px] text-[#6B615A] pt-0.5">{update.generationReason}</p>
                </div>
              </div>

              {/* Related Complaint IDs & View Original Complaints */}
              <div className="bg-white rounded-xl border border-[#E6D9C9] p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold text-[#25221F]">
                    Related Complaint IDs ({update.complaintIds.length})
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowOriginalComplaints((v) => !v)}
                      className="h-8 px-3 rounded-lg bg-[#FDF0EA] hover:bg-[#FCE2D5] border border-[#F0C8B6] text-[#A63D12] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <FileSearch className="w-3.5 h-3.5" />
                      <span>
                        {showOriginalComplaints
                          ? "Hide Original Complaints"
                          : "View Original Complaints"}
                      </span>
                    </button>
                    <Link
                      href="/admin/complaints"
                      className="h-8 px-3 rounded-lg border border-[#E6D9C9] bg-white hover:bg-[#F7ECDF] text-[#25221F] text-xs font-semibold inline-flex items-center gap-1"
                    >
                      <span>Open Queue</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {update.complaintIds.slice(0, 14).map((cid) => (
                    <span
                      key={cid}
                      className="px-2 py-0.5 rounded bg-slate-100 text-[#172033] text-[10.5px] font-mono"
                    >
                      {cid}
                    </span>
                  ))}
                  {update.complaintIds.length > 14 && (
                    <span className="px-2 py-0.5 text-[10.5px] text-slate-500">
                      +{update.complaintIds.length - 14} more
                    </span>
                  )}
                </div>

                {showOriginalComplaints && (
                  <div className="mt-2 pt-2.5 border-t border-[#F1E8DC] space-y-2 max-h-56 overflow-y-auto">
                    {update.complaintSamples.map((c) => (
                      <div
                        key={c.grievanceId}
                        className="rounded-lg bg-[#FDF8F3] border border-[#EADBC8] p-2.5 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <span className="font-mono font-semibold text-[#C65325]">
                            {c.grievanceId}
                          </span>
                          <span className="text-[10.5px] text-[#6B615A]">
                            {c.status} • {c.priority} • {c.submissionDate}
                          </span>
                        </div>
                        <p className="text-[11.5px] text-[#25221F]">{c.description}</p>
                        {c.resolutionText && (
                          <p className="text-[11px] text-emerald-800">
                            <strong>Official Remark:</strong> {c.resolutionText}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {mode === "APPROVE" && (
            <div className="space-y-3 bg-white rounded-xl border border-[#E6D9C9] p-4">
              <h3 className="text-sm font-bold text-[#25221F]">
                Edit &amp; Publish AI-Detected Update
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Category</label>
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
                <label className="block text-xs font-semibold mb-1">
                  Public Announcement Description *
                </label>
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
                    Expiry Date (Optional)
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
                  Verified Administrative Instructions (Optional)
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

          {mode === "VERIFY" && (
            <div className="space-y-3 bg-white rounded-xl border border-amber-200 p-4">
              <h3 className="text-sm font-bold text-amber-900">
                Mark for Departmental Verification
              </h3>
              <textarea
                rows={3}
                value={adminNotes}
                onChange={(e) => setAdminNotes(e.target.value)}
                placeholder="Add verification notes for department officer..."
                className="w-full p-2.5 rounded-lg border border-amber-200 text-xs"
              />
            </div>
          )}

          {mode === "REJECT" && (
            <div className="space-y-3 bg-white rounded-xl border border-rose-200 p-4">
              <h3 className="text-sm font-bold text-rose-900">Reject AI Suggestion</h3>
              <textarea
                rows={3}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="Enter reason for rejecting this AI suggestion..."
                className="w-full p-2.5 rounded-lg border border-rose-200 text-xs"
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#FDF8F3] border-t border-[#E6D9C9] flex flex-wrap items-center justify-between gap-2">
          {mode !== "DETAILS" ? (
            <>
              <button
                type="button"
                onClick={() => setMode("DETAILS")}
                disabled={submitting}
                className="h-9 px-3.5 rounded-lg border border-[#E6D9C9] bg-white text-xs font-semibold text-[#25221F] cursor-pointer"
              >
                ← Back
              </button>
              <div className="flex items-center gap-2">
                {mode === "APPROVE" && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => void runAction("SAVE_DRAFT")}
                    className="h-9 px-3.5 rounded-lg border border-[#E6D9C9] bg-white hover:bg-[#F7ECDF] text-xs font-semibold text-[#25221F] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Bookmark className="w-3.5 h-3.5" />
                    <span>Save as Draft</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() =>
                    void runAction(
                      mode === "APPROVE"
                        ? "APPROVE_AND_PUBLISH"
                        : mode === "VERIFY"
                          ? "REQUEST_VERIFICATION"
                          : "REJECT"
                    )
                  }
                  className={`h-9 px-4 rounded-lg text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60 ${
                    mode === "REJECT"
                      ? "bg-rose-600 hover:bg-rose-700"
                      : mode === "VERIFY"
                        ? "bg-amber-600 hover:bg-amber-700"
                        : "bg-[#C65325] hover:bg-[#AE451B]"
                  }`}
                >
                  {submitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>
                    {mode === "APPROVE"
                      ? "Confirm & Publish"
                      : mode === "VERIFY"
                        ? "Mark for Verification"
                        : "Confirm Rejection"}
                  </span>
                </button>
              </div>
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
              {canAct && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMode("VERIFY")}
                    className="h-9 px-3 rounded-lg border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <ShieldAlert className="w-3.5 h-3.5" />
                    <span>Request Verification</span>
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
