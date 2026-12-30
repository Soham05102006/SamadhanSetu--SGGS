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
import { formatLocalizedNumber, toLocalizedDigits } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";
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
  const [lang] = usePortalLang();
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
    <div className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] shadow-sm overflow-hidden animate-fade-slide-up">
      <div className="bg-[#C24A18] px-5 sm:px-6 py-4 text-white flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-[#FFFDFB]/10 border border-white/15 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-[#2F6B4F]" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-serif text-base sm:text-lg font-bold leading-tight">{t.reviewTitle}</h2>
            <p className="text-[11px] text-slate-300">
              {lang === "mr"
                ? "टप्पा ५: अंतिम सबमिशनपूर्वी श्रेणी, विभाग, प्राधान्य आणि ठिकाण तपासा."
                : lang === "hi"
                  ? "चरण 5: अंतिम सबमिशन से पहले श्रेणी, विभाग, प्राथमिकता और स्थान सत्यापित करें।"
                  : "Step 5: Verify category, department, priority, and location before final submission."}
            </p>
          </div>
        </div>
        <span className="text-xs font-semibold px-3 py-1 rounded-md bg-[#FFFDFB] text-[#C24A18]">
          {Number.isFinite(preview.confidence) && preview.confidence > 0
            ? lang === "mr"
              ? `एआय खात्री: ${toLocalizedDigits(Math.round(preview.confidence * 100), lang)}%`
              : lang === "hi"
                ? `AI विश्वास: ${toLocalizedDigits(Math.round(preview.confidence * 100), lang)}%`
                : `AI Confidence: ${Math.round(preview.confidence * 100)}%`
            : lang === "mr"
              ? "खात्री उपलब्ध नाही"
              : lang === "hi"
                ? "विश्वास स्तर उपलब्ध नहीं"
                : "Confidence unavailable"}
        </span>
      </div>

      <div className="p-5 sm:p-6 space-y-5 bg-[#FDF8F3]">
        {/* AI Classification & Routing Explanation */}
        <div
          aria-labelledby="why-routed-heading"
          className="rounded-lg border border-[#E9DDD0] bg-[#FFFDFB] p-4 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="why-routed-heading" className="text-xs sm:text-sm font-bold text-[#15110E] flex items-center gap-1.5">
              <Sparkles className="w-4 h-4 text-[#C24A18] shrink-0" aria-hidden="true" />
              {lang === "mr"
                ? "हा विभाग का सुचवला गेला?"
                : lang === "hi"
                  ? "यह विभाग क्यों सुझाया गया?"
                  : "Why was this routed here?"}
            </h3>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#F7ECDF] text-[#6B4A35] border border-[#E8D7C3]">
              {lang === "mr"
                ? "AI सूचना • अधिकारी पुनरावलोकनासाठी प्रलंबित"
                : lang === "hi"
                  ? "AI सुझाव • अधिकारी समीक्षा लंबित"
                  : "AI Suggestion • Pending Human Officer Review"}
            </span>
          </div>
          <p className="text-xs text-[#4A423B] leading-relaxed">
            {lang === "mr" ? (
              <>
                तुमच्या तक्रार वर्णनानुसार, समाधानसेतू AI ने{" "}
                <strong className="text-[#15110E]">{preview.department.department_name}</strong>{" "}
                (<strong className="text-[#15110E]">{preview.category.subcategory}</strong>, प्राधान्य:{" "}
                <strong className="text-[#15110E]">{preview.priority}</strong>) सुचवले आहे
                {Number.isFinite(preview.confidence) && preview.confidence > 0
                  ? ` (${toLocalizedDigits(Math.round(preview.confidence * 100), lang)}% खात्री).`
                  : " (खात्री उपलब्ध नाही)."}
              </>
            ) : lang === "hi" ? (
              <>
                आपके शिकायत विवरण के आधार पर समाधानसेतु AI ने{" "}
                <strong className="text-[#15110E]">{preview.department.department_name}</strong>{" "}
                (<strong className="text-[#15110E]">{preview.category.subcategory}</strong>, प्राथमिकता:{" "}
                <strong className="text-[#15110E]">{preview.priority}</strong>) का सुझाव दिया है
                {Number.isFinite(preview.confidence) && preview.confidence > 0
                  ? ` (${toLocalizedDigits(Math.round(preview.confidence * 100), lang)}% मॉडल विश्वास)।`
                  : " (विश्वास स्तर उपलब्ध नहीं)।"}
              </>
            ) : (
              <>
                Based on your complaint description, SamadhanSetu AI suggests{" "}
                <strong className="text-[#15110E]">{preview.department.department_name}</strong>{" "}
                under{" "}
                <strong className="text-[#15110E]">{preview.category.subcategory}</strong>{" "}
                with <strong className="text-[#15110E]">{preview.priority}</strong> priority
                {Number.isFinite(preview.confidence) && preview.confidence > 0
                  ? ` (${Math.round(preview.confidence * 100)}% model confidence).`
                  : " (Confidence unavailable)."}
              </>
            )}
          </p>
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#5D534A]">
            {preview.evidence?.length > 0 && (
              <span>
                <strong>{lang === "mr" ? "आधार संकेत:" : lang === "hi" ? "मुख्य संकेत:" : "Supporting signals:"}</strong>{" "}
                {preview.evidence.slice(0, 5).join(", ")}
              </span>
            )}
            {preview.priorityRationale && (
              <span>
                <strong>{lang === "mr" ? "घटक:" : lang === "hi" ? "कारण:" : "Factors:"}</strong>{" "}
                {preview.priorityRationale}
              </span>
            )}
          </div>
          <p className="text-[11px] text-[#6B615A]">
            {lang === "mr"
              ? "सबमिट करण्यापूर्वी तुम्ही खालील सुचवलेली श्रेणी बदलू शकता; अंतिम निर्णय व कार्यवाही अधिकृत अधिकाऱ्याच्या देखरेखीखाली राहते."
              : lang === "hi"
                ? "सबमिट करने से पहले आप नीचे सुझाई गई श्रेणी बदल सकते हैं; अंतिम निर्णय अधिकृत अधिकारी की समीक्षा के अधीन रहेगा।"
                : "You can change the suggested category below before submitting; final routing and actions remain under authorized officer review."}
          </p>
        </div>
        {preview.policyFlags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            {preview.policyFlags.map((flag) => (
              <PolicyFlagBadge key={flag} flag={flag} />
            ))}
          </div>
        )}

        {(preview.category.sensitive || preview.category.identity_hiding) && (
          <div className="bg-[#E3EFE6] border border-[#CBE0D1] rounded-lg p-3.5 text-sm text-teal-950 flex items-start gap-2.5">
            <EyeOff className="w-5 h-5 shrink-0 mt-0.5 text-[#2F6B4F]" aria-hidden="true" />
            <div>
              <div className="font-bold text-xs sm:text-sm">
                Sensitive Case &amp; Identity Protection Active
              </div>
              <div className="text-xs mt-0.5 text-teal-900">
                Your name and contact details are automatically hidden from general queues, and this grievance requires mandatory human officer review (never auto-closed).
              </div>
            </div>
          </div>
        )}

        {preview.suspectedSpam && (
          <div className="bg-rose-50 border border-rose-200 rounded-lg p-3.5 text-sm text-rose-900 flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
            <div>
              <div className="font-bold">Flagged for Officer Verification</div>
              <div className="text-xs mt-0.5">{preview.spamReason}</div>
            </div>
          </div>
        )}

        {preview.followUpQuestions.length > 0 && (
          <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 text-sm text-amber-950 space-y-2">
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

        <div className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-4 sm:p-5 space-y-4">
          <div>
            <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B615A]">
              {t.aiSummaryHeading}
            </div>
            <p className="text-sm text-[#15110E] font-medium mt-1.5 leading-relaxed">
              {preview.aiSummary}
            </p>
          </div>

          <div className="rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] px-3.5 py-2.5">
            <div className="text-[11px] font-semibold text-[#6B615A] mb-1">
              {lang === "mr"
                ? "तुमचा मूळ तक्रार मजकूर (जसाच्या तसा जतन)"
                : lang === "hi"
                  ? "आपका मूल शिकायत विवरण (यथावत सुरक्षित)"
                  : "Your Original Complaint Text (Preserved Verbatim)"}
            </div>
            <p className="text-xs text-[#15110E] whitespace-pre-wrap">{complaintText}</p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div className="rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] p-3">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="review-category-select"
                  className="text-[11px] font-semibold text-[#6B615A]"
                >
                  {t.categoryLabel}
                </label>
                {updatingCategory && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C24A18]" aria-hidden="true" />
                )}
              </div>
              <select
                id="review-category-select"
                disabled={updatingCategory}
                value={overrideCategoryId || preview.category.category_id}
                onChange={(e) => handleCategoryChange(e.target.value)}
                className="mt-1.5 w-full rounded-lg border border-[#E9DDD0] bg-[#FFFDFB] px-2.5 py-2 text-xs font-semibold text-[#15110E] focus:border-[#C24A18] focus:outline-none"
              >
                {categories.map((c) => (
                  <option key={c.category_id} value={c.category_id}>
                    {c.category_id}: {c.category} — {c.subcategory}
                  </option>
                ))}
              </select>
            </div>

            <div className="rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] p-3">
              <div className="text-[11px] font-semibold text-[#6B615A] flex items-center gap-1">
                <Building2 className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
                {t.deptLabel}
              </div>
              <div className="mt-1.5 text-sm font-bold text-[#C24A18]">
                {preview.department.department_name}
              </div>
              <div className="text-[11px] text-[#6B615A] mt-0.5">
                {lang === "mr" ? "विभाग आयडी:" : lang === "hi" ? "विभाग आईडी:" : "Dept ID:"} {preview.department.department_id}
              </div>
            </div>

            <div className="rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] p-3">
              <div className="text-[11px] font-semibold text-[#6B615A] flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-[#2F6B4F]" aria-hidden="true" />
                {t.prioritySlaLabel}
              </div>
              <div className="mt-1.5 flex items-center gap-2">
                <PriorityBadge priority={preview.priority} />
                <span className="text-xs font-semibold text-[#2B2420]">
                  {lang === "mr"
                    ? `${toLocalizedDigits(preview.category.sla_days, lang)} दिवस लक्ष्य SLA`
                    : lang === "hi"
                      ? `${toLocalizedDigits(preview.category.sla_days, lang)} दिन लक्ष्य SLA`
                      : `${preview.category.sla_days} day(s) target SLA`}
                </span>
              </div>
              <div className="text-[11px] text-[#6B615A] mt-1">{preview.priorityRationale}</div>
            </div>

            <div className="rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] p-3">
              <div className="text-[11px] font-semibold text-[#6B615A] flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
                {t.locationLabel}
              </div>
              <div className="mt-1.5 text-sm font-semibold text-[#15110E]">
                {preview.locality || (lang === "mr" ? "अनिर्दिष्ट" : lang === "hi" ? "अनिर्दिष्ट" : "Unspecified")},{" "}
                {preview.taluka || (lang === "mr" ? "अनिर्दिष्ट" : lang === "hi" ? "अनिर्दिष्ट" : "Unspecified")}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-[#6B615A]">
                {citizenName && (
                  <span>
                    {lang === "mr" ? "नागरिक:" : lang === "hi" ? "नागरिक:" : "Citizen:"} {citizenName}
                  </span>
                )}
                {citizenContact && (
                  <span>
                    {lang === "mr" ? "संपर्क:" : lang === "hi" ? "संपर्क:" : "Contact:"} {citizenContact}
                  </span>
                )}
                {filesCount > 0 && (
                  <span className="inline-flex items-center gap-1 font-medium text-[#C24A18]">
                    <Paperclip className="w-3 h-3" aria-hidden="true" />
                    {lang === "mr"
                      ? `${formatLocalizedNumber(filesCount, lang)} कागदपत्रे/फोटो`
                      : lang === "hi"
                        ? `${formatLocalizedNumber(filesCount, lang)} संलग्नक`
                        : `${filesCount} attachment(s)`}
                  </span>
                )}
              </div>
            </div>
          </div>

          {(preview.evidence.length > 0 || preview.incidentMatchStatus !== "NONE") && (
            <div className="border-t border-[#EFE5DA] pt-3 space-y-2 text-xs">
              {preview.incidentMatchStatus !== "NONE" && (
                <div className="rounded-lg bg-[#FCEEE5]/70 border border-[#E8D7C3] p-3 flex items-start gap-2">
                  <GitMerge className="w-4 h-4 text-[#C24A18] shrink-0 mt-0.5" aria-hidden="true" />
                  <div>
                    <div className="font-semibold text-[#C24A18]">
                      {preview.incidentMatchStatus === "CONFIRMED_GROUP"
                        ? preview.matchedIncident
                          ? `Linked to Incident Cluster ${preview.matchedIncident.incident_id}`
                          : `Matches Existing Report ${preview.possibleMatchGrievanceId}`
                        : `Possible Incident Match (${preview.possibleMatchGrievanceId})`}
                    </div>
                    {preview.incidentMatchEvidence.length > 0 && (
                      <div className="text-[11px] text-[#2B2420] mt-0.5">
                        {preview.incidentMatchEvidence[0]}
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-start gap-2 text-[#6B615A]">
                <ShieldCheck className="w-4 h-4 text-[#2F6B4F] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <span className="font-semibold text-[#2B2420]">
                    {lang === "mr" ? "धोरण टीप:" : lang === "hi" ? "नीति टिप्पणी:" : "Policy Note:"}
                  </span>{" "}
                  {preview.policyRationale}
                </div>
              </div>
            </div>
          )}
        </div>

        {submitError && (
          <div
            role="alert"
            className="rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-sm px-4 py-3"
          >
            {submitError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            disabled={submitting || updatingCategory}
            onClick={onConfirmSubmit}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-sm font-semibold shadow-sm disabled:opacity-60 transition-all cursor-pointer"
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
                <CheckCircle2 className="w-4 h-4 text-[#2F6B4F]" aria-hidden="true" />
              </>
            )}
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={onBackEdit}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-[#FFFDFB] border border-[#E9DDD0] text-[#15110E] text-sm font-semibold hover:bg-[#FBF4EC] transition-colors cursor-pointer"
          >
            <Edit3 className="w-4 h-4" aria-hidden="true" />
            <span>{t.backEditBtn}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
