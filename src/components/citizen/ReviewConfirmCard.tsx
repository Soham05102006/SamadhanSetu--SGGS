"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Clock,
  Edit3,
  EyeOff,
  GitMerge,
  Loader2,
  MapPin,
  Paperclip,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { PolicyFlagBadge, PriorityBadge } from "@/components/Badges";
import type { UI_COPY } from "@/lib/i18n";
import type { CategoryRecord, TriagePreviewResult } from "@/lib/types";

type CopyType = (typeof UI_COPY)["en"];

interface ReviewConfirmCardProps {
  t: CopyType;
  preview: TriagePreviewResult;
  categories: CategoryRecord[];
  overrideCategoryId: string;
  complaintText: string;
  citizenName: string;
  citizenContact: string;
  filesCount: number;
  submitting: boolean;
  submitError: string | null;
  onOverrideCategory: (categoryId: string) => Promise<void>;
  onConfirmSubmit: () => void;
  onBackEdit: () => void;
}

export function ReviewConfirmCard({
  t,
  preview,
  categories,
  overrideCategoryId,
  complaintText,
  citizenName,
  citizenContact,
  filesCount,
  submitting,
  submitError,
  onOverrideCategory,
  onConfirmSubmit,
  onBackEdit,
}: ReviewConfirmCardProps) {
  const [updatingCategory, setUpdatingCategory] = useState(false);

  async function handleCategoryChange(nextCat: string) {
    setUpdatingCategory(true);
    try {
      await onOverrideCategory(nextCat);
    } finally {
      setUpdatingCategory(false);
    }
  }

  return (
    <div className="bg-white rounded-2xl border border-[#a3d1ba] shadow-md overflow-hidden animate-fade-slide-up">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-[#143d2b] to-[#1e573e] px-5 sm:px-6 py-4 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-white/15 border border-white/20 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-emerald-200" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-base sm:text-lg font-bold leading-tight">{t.reviewTitle}</h2>
            <p className="text-[11px] text-emerald-100/85">
              Verify category, department, priority, and location before final submission.
            </p>
          </div>
        </div>
        <span className="text-xs font-bold px-3 py-1 rounded-full bg-white text-[#143d2b] shadow-xs">
          AI Confidence: {Math.round(preview.confidence * 100)}%
        </span>
      </div>

      <div className="p-5 sm:p-6 space-y-5 bg-[#f7fbf9]">
        {/* Policy Flags */}
        {preview.policyFlags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {preview.policyFlags.map((flag) => (
              <PolicyFlagBadge key={flag} flag={flag} />
            ))}
          </div>
        )}

        {/* Sensitive / Identity Protection Notice */}
        {(preview.category.sensitive || preview.category.identity_hiding) && (
          <div className="bg-emerald-50 border border-emerald-300 rounded-xl p-3.5 text-sm text-emerald-950 flex items-start gap-2.5">
            <EyeOff className="w-5 h-5 shrink-0 mt-0.5 text-emerald-800" aria-hidden="true" />
            <div>
              <div className="font-bold text-xs sm:text-sm">
                Sensitive Case &amp; Identity Protection Active
              </div>
              <div className="text-xs mt-0.5 text-emerald-900">
                Your name and contact details are automatically hidden from general queues, and this grievance requires mandatory human officer review (never auto-closed).
              </div>
            </div>
          </div>
        )}

        {/* Suspected Spam Warning */}
        {preview.suspectedSpam && (
          <div className="bg-rose-50 border border-rose-300 rounded-xl p-3.5 text-sm text-rose-900 flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="font-bold">Flagged for Officer Verification</div>
              <div className="text-xs mt-0.5">{preview.spamReason}</div>
            </div>
          </div>
        )}

        {/* Missing Information Warning */}
        {preview.followUpQuestions.length > 0 && (
          <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 text-sm text-amber-950 space-y-2">
            <div className="font-bold flex items-center gap-1.5 text-xs sm:text-sm">
              <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
              {t.missingInfoTitle}
            </div>
            <ul className="list-disc pl-5 text-xs space-y-1">
              {preview.followUpQuestions.map((q, i) => (
                <li key={i}>{q}</li>
              ))}
            </ul>
            <p className="text-xs font-medium text-amber-900">{t.missingInfoHint}</p>
          </div>
        )}

        {/* Main Structured Summary Card */}
        <div className="bg-white rounded-2xl border border-[#cde4d8] p-4 sm:p-5 space-y-4 shadow-xs">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#527061]">
              {t.aiSummaryHeading}
            </div>
            <p className="text-sm text-[#102a1e] font-medium mt-1.5 leading-relaxed">
              {preview.aiSummary}
            </p>
          </div>

          {/* Original Complaint Snippet */}
          <div className="rounded-xl bg-[#f4f9f6] border border-[#e0efe7] px-3.5 py-2.5">
            <div className="text-[11px] font-semibold text-[#527061] mb-1">
              Your Original Complaint Text (Preserved Verbatim)
            </div>
            <p className="text-xs text-[#102a1e] whitespace-pre-wrap">{complaintText}</p>
          </div>

          {/* Editable Category & Read-Only Triage Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="rounded-xl bg-[#f8fcfa] border border-[#cde4d8] p-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="review-category-select"
                  className="text-[11px] font-semibold text-[#527061]"
                >
                  {t.categoryLabel}
                </label>
                {updatingCategory && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#143d2b]" aria-hidden="true" />
                )}
              </div>
              <select
                id="review-category-select"
                disabled={updatingCategory}
                value={overrideCategoryId || preview.category.category_id}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#cde4d8] bg-white px-2.5 py-2 text-xs font-semibold text-[#102a1e] focus:border-[#143d2b] focus:outline-none"
              >
                {categories.map((c) => (
                  <option key={c.category_id} value={c.category_id}>
                    {c.category_id}: {c.category} — {c.subcategory}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-xl bg-[#f8fcfa] border border-[#cde4d8] p-3">
              <div className="text-[11px] font-semibold text-[#527061] flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
                {t.deptLabel}
              </div>
              <div className="mt-1.5 text-sm font-bold text-[#143d2b]">
                {preview.department.department_name}
              </div>
              <div className="text-[11px] text-[#527061] mt-0.5">
                Dept ID: {preview.department.department_id}
              </div>
            </div>

            <div className="rounded-xl bg-[#f8fcfa] border border-[#cde4d8] p-3">
              <div className="text-[11px] font-semibold text-[#527061] flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                {t.prioritySlaLabel}
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <PriorityBadge priority={preview.priority} />
                <span className="text-xs font-semibold text-[#2f4f3f]">
                  {preview.category.sla_days} day(s) target SLA
                </span>
              </div>
              <div className="text-[11px] text-[#527061] mt-1">{preview.priorityRationale}</div>
            </div>

            <div className="rounded-xl bg-[#f8fcfa] border border-[#cde4d8] p-3">
              <div className="text-[11px] font-semibold text-[#527061] flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                {t.locationLabel}
              </div>
              <div className="mt-1.5 text-sm font-semibold text-[#102a1e]">
                {preview.locality || "Unspecified"}, {preview.taluka || "Unspecified"}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-[#527061]">
                {citizenName && <span>Citizen: {citizenName}</span>}
                {citizenContact && <span>Contact: {citizenContact}</span>}
                {filesCount > 0 && (
                  <span className="inline-flex items-center gap-1 font-medium text-[#143d2b]">
                    <Paperclip className="w-3 h-3" aria-hidden="true" />
                    {filesCount} attachment(s)
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Evidence & Incident Grouping Info */}
          {(preview.evidence.length > 0 || preview.incidentMatchStatus !== "NONE") && (
            <div className="border-t border-[#e8f5ee] pt-3 space-y-2 text-xs">
              {preview.incidentMatchStatus !== "NONE" && (
                <div className="rounded-xl bg-[#f4f9f6] border border-[#cde4d8] p-3 flex items-start gap-2">
                  <GitMerge className="w-4 h-4 text-[#143d2b] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <div className="font-semibold text-[#143d2b]">
                      {preview.incidentMatchStatus === "CONFIRMED_GROUP"
                        ? preview.matchedIncident
                          ? `Linked to Incident Cluster ${preview.matchedIncident.incident_id}`
                          : `Matches Existing Report ${preview.possibleMatchGrievanceId}`
                        : `Possible Incident Match (${preview.possibleMatchGrievanceId})`}
                    </div>
                    {preview.incidentMatchEvidence.length > 0 && (
                      <div className="text-[11px] text-[#2f4f3f] mt-0.5">
                        {preview.incidentMatchEvidence[0]}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-start gap-2 text-[#527061]">
                <ShieldCheck className="w-4 h-4 text-[#143d2b] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <span className="font-semibold text-[#2f4f3f]">Policy Note:</span>{" "}
                  {preview.policyRationale}
                </div>
              </div>
            </div>
          )}
        </div>

        {submitError && (
          <div
            role="alert"
            className="rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm px-4 py-3"
          >
            {submitError}
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={submitting || updatingCategory}
            onClick={onConfirmSubmit}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-[#143d2b] to-[#1e573e] hover:from-[#194b35] hover:to-[#24684a] text-white text-sm font-bold shadow-md shadow-emerald-950/15 disabled:opacity-60 transition-all cursor-pointer"
          >
            {submitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>{t.submittingBtn}</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>{t.confirmBtn}</span>
                <CheckCircle2 className="w-4 h-4 text-emerald-200" aria-hidden="true" />
              </>
            )}
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={onBackEdit}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-white border border-[#cde4d8] text-[#143d2b] text-sm font-semibold hover:bg-[#e8f5ee] transition-colors cursor-pointer"
          >
            <Edit3 className="w-4 h-4" aria-hidden="true" />
            <span>{t.backEditBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
}

