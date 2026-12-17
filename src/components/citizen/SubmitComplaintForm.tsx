"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Droplets,
  Eraser,
  FileText,
  Loader2,
  Mail,
  MapPin,
  Mic,
  MicOff,
  Navigation,
  Phone,
  Sparkles,
  Trash2,
  Upload,
  User,
  Zap,
} from "lucide-react";
import { PriorityBadge } from "@/components/Badges";
import type { LangCode, UI_COPY } from "@/lib/i18n";
import type { TriagePreviewResult } from "@/lib/types";

type CopyType = (typeof UI_COPY)["en"];

const MAX_FILES = 5;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/png", "application/pdf"]);
const ALLOWED_EXTENSIONS = /\.(jpe?g|png|pdf)$/i;

export function validateCitizenContact(raw: string): {
  valid: boolean;
  kind: "empty" | "phone" | "email" | "invalid";
} {
  const value = raw.trim();
  if (!value) return { valid: true, kind: "empty" };
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) {
    return { valid: true, kind: "email" };
  }
  const digitsOnly = value.replace(/[\s\-().]/g, "");
  if (/^(\+91|91|0)?[6-9]\d{9}$/.test(digitsOnly) || /^\+?\d{10,13}$/.test(digitsOnly)) {
    return { valid: true, kind: "phone" };
  }
  return { valid: false, kind: "invalid" };
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

interface SubmitComplaintFormProps {
  t: CopyType;
  lang: LangCode;
  onChangeLang: (code: LangCode) => void;
  talukas: string[];
  complaintText: string;
  onChangeComplaintText: (val: string) => void;
  taluka: string;
  onChangeTaluka: (val: string) => void;
  locality: string;
  onChangeLocality: (val: string) => void;
  citizenName: string;
  onChangeCitizenName: (val: string) => void;
  citizenContact: string;
  onChangeCitizenContact: (val: string) => void;
  files: File[];
  onChangeFiles: (files: File[]) => void;
  listening: boolean;
  voiceSupported: boolean;
  voiceNotice: string | null;
  onToggleVoice: () => void;
  livePreview: TriagePreviewResult | null;
  analyzingLive: boolean;
  analyzing: boolean;
  submitError: string | null;
  onSubmitAnalyze: (e: React.FormEvent) => void;
}

export function SubmitComplaintForm({
  t,
  lang,
  onChangeLang,
  talukas,
  complaintText,
  onChangeComplaintText,
  taluka,
  onChangeTaluka,
  locality,
  onChangeLocality,
  citizenName,
  onChangeCitizenName,
  citizenContact,
  onChangeCitizenContact,
  files,
  onChangeFiles,
  listening,
  voiceSupported,
  voiceNotice,
  onToggleVoice,
  livePreview,
  analyzingLive,
  analyzing,
  submitError,
  onSubmitAnalyze,
}: SubmitComplaintFormProps) {
  const [showDemoSamples, setShowDemoSamples] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [contactTouched, setContactTouched] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const contactValidation = useMemo(
    () => validateCitizenContact(citizenContact),
    [citizenContact]
  );

  // Create & cleanly revoke object URLs for image attachment previews
  const previewUrls = useMemo(() => {
    return files.map((file) =>
      file.type.startsWith("image/") ? URL.createObjectURL(file) : null
    );
  }, [files]);

  useEffect(() => {
    return () => {
      previewUrls.forEach((url) => {
        if (url) URL.revokeObjectURL(url);
      });
    };
  }, [previewUrls]);

  function handleIncomingFiles(incoming: FileList | File[]) {
    setFileError(null);
    const list = Array.from(incoming);
    if (list.length === 0) return;

    const nextFiles = [...files];
    const errors: string[] = [];

    for (const file of list) {
      const mimeOk = ALLOWED_MIME_TYPES.has(file.type);
      const extOk = ALLOWED_EXTENSIONS.test(file.name);
      if (!mimeOk && !extOk) {
        errors.push(`"${file.name}" is not a supported JPG, PNG, or PDF file.`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        errors.push(`"${file.name}" exceeds the 5 MB file size limit.`);
        continue;
      }
      if (nextFiles.length >= MAX_FILES) {
        errors.push(`Maximum ${MAX_FILES} attachments allowed per complaint.`);
        break;
      }
      const duplicate = nextFiles.some(
        (existing) => existing.name === file.name && existing.size === file.size
      );
      if (!duplicate) {
        nextFiles.push(file);
      }
    }

    if (errors.length > 0) {
      setFileError(errors[0]);
    }
    onChangeFiles(nextFiles);
  }

  function removeFile(index: number) {
    setFileError(null);
    onChangeFiles(files.filter((_, i) => i !== index));
  }

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setContactTouched(true);
    if (!contactValidation.valid) return;
    onSubmitAnalyze(e);
  }

  const trimmedLen = complaintText.trim().length;
  const charCount = complaintText.length;

  const demoSamples = [
    {
      id: "pipeline",
      title: "Pipeline Leak",
      langBadge: "EN",
      langCode: "en" as LangCode,
      categoryHint: "Water Supply",
      snippet: "Water pipeline leaking near Mukhed Town main road",
      text: "Water pipeline is leaking continuously near Mukhed Town main road and wasting water.",
      taluka: "Mukhed",
      locality: "Mukhed Town",
      icon: Droplets,
      tone: "bg-white border-[#cde4d8] hover:border-emerald-500 text-[#143d2b]",
    },
    {
      id: "pothole",
      title: "रस्ता खड्डा",
      langBadge: "MR",
      langCode: "mr" as LangCode,
      categoryHint: "Roads & Potholes",
      snippet: "नांदेड वजिराबाद परिसरात रस्त्यावर मोठा खड्डा",
      text: "रस्त्यावर मोठा खड्डा पडला आहे, नांदेड वजिराबाद परिसरात अपघात होण्याचा धोका आहे.",
      taluka: "Nanded",
      locality: "Vazirabad",
      icon: AlertTriangle,
      tone: "bg-white border-[#cde4d8] hover:border-emerald-500 text-[#143d2b]",
    },
    {
      id: "hazard",
      title: "Sensitive Hazard",
      langBadge: "HI",
      langCode: "hi" as LangCode,
      categoryHint: "Exposed Wire • Identity Protected",
      snippet: "किनवट में बिजली का तार खुला लटक रहा है",
      text: "किनवट में बिजली का तार खुला लटक रहा है, तुरंत जांच की आवश्यकता है।",
      taluka: "Kinwat",
      locality: "Kinwat Town",
      icon: Zap,
      tone: "bg-rose-50/70 border-rose-200 hover:border-rose-400 text-rose-950",
    },
    {
      id: "missing-loc",
      title: "Missing Location",
      langBadge: "HI",
      langCode: "hi" as LangCode,
      categoryHint: "Triggers Needs Info Follow-up",
      snippet: "यहाँ नाली जाम है और पानी भर रहा है",
      text: "यहाँ नाली जाम है और पानी भर रहा है।",
      taluka: "",
      locality: "",
      icon: MapPin,
      tone: "bg-amber-50/70 border-amber-200 hover:border-amber-400 text-amber-950",
    },
  ];

  return (
    <form onSubmit={handleFormSubmit} className="space-y-5" noValidate>
      {/* STEP 1 – Describe Your Issue */}
      <div className="bg-white rounded-2xl border border-[#cde4d8] p-5 sm:p-6 shadow-sm space-y-4 transition-shadow hover:shadow-md">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-[#143d2b] text-white text-[11px] font-bold tracking-wide shrink-0 mt-0.5">
              {t.stepBadgePrefix} 1
            </span>
            <div>
              <label
                htmlFor="citizen-complaint-text"
                className="text-base font-bold text-[#102a1e] block"
              >
                {t.step1Title.replace(/^\d+\.\s*/, "")}
              </label>
              <p className="text-xs text-[#527061] mt-0.5">{t.step1Subtitle}</p>
            </div>
          </div>

          {/* Voice Input Button */}
          <div className="shrink-0">
            {voiceSupported ? (
              <button
                type="button"
                onClick={onToggleVoice}
                aria-pressed={listening}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold border transition-all duration-200 cursor-pointer ${
                  listening
                    ? "bg-rose-50 text-rose-800 border-rose-300 shadow-sm ring-2 ring-rose-200"
                    : "bg-[#f4f9f6] text-[#143d2b] border-[#cde4d8] hover:bg-[#e8f5ee] hover:border-emerald-400"
                }`}
              >
                {listening ? (
                  <>
                    <MicOff className="w-4 h-4 animate-pulse" aria-hidden="true" />
                    <span>{t.voiceStop}</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4" aria-hidden="true" />
                    <span>{t.voiceStart}</span>
                  </>
                )}
              </button>
            ) : (
              <span className="inline-block text-[11px] text-[#527061] bg-[#f4f9f6] px-2.5 py-1.5 rounded-lg border border-[#e0efe7]">
                {t.voiceUnsupported}
              </span>
            )}
          </div>
        </div>

        {voiceNotice && (
          <div
            role="status"
            className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{voiceNotice}</span>
          </div>
        )}

        {/* Textarea + Clear Button */}
        <div className="relative">
          <textarea
            id="citizen-complaint-text"
            required
            rows={5}
            maxLength={2000}
            value={complaintText}
            onChange={(e) => onChangeComplaintText(e.target.value)}
            placeholder={t.complaintPlaceholder}
            className="w-full min-h-[132px] rounded-xl border border-[#cde4d8] bg-[#f8fcfa] px-4 py-3 text-sm text-[#102a1e] placeholder:text-[#739182] transition-all focus:bg-white focus:border-[#143d2b] focus:ring-4 focus:ring-emerald-600/10 focus:outline-none"
          />

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              {trimmedLen > 0 && trimmedLen < 15 ? (
                <span className="text-amber-700 font-medium">{t.minCharsHint}</span>
              ) : trimmedLen >= 15 ? (
                <span className="inline-flex items-center gap-1 text-emerald-800 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  Detailed description ready
                </span>
              ) : (
                <span className="text-[#527061]">{t.minCharsHint}</span>
              )}
            </div>

            <div className="flex items-center gap-3">
              {complaintText.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeComplaintText("")}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#527061] hover:text-rose-700 transition-colors cursor-pointer"
                >
                  <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
                  {t.clearTextBtn}
                </button>
              )}
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  charCount > 1800 ? "text-amber-700 font-semibold" : "text-[#527061]"
                }`}
              >
                {charCount} / 2000 {t.charCountSuffix}
              </span>
            </div>
          </div>
        </div>

        {/* Real-time AI Suggestion Strip while typing */}
        {(analyzingLive || livePreview) && (
          <div className="rounded-xl bg-gradient-to-r from-[#f0f9f4] to-[#e8f5ee] border border-[#cde4d8] px-3.5 py-3 text-xs space-y-2 animate-fade-slide-up">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 font-bold text-[#143d2b]">
                {analyzingLive ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                )}
                <span>{t.liveAiBadge}</span>
              </div>
              {livePreview && (
                <div className="flex items-center gap-2">
                  <PriorityBadge priority={livePreview.priority} />
                  <span className="text-[11px] font-semibold text-[#143d2b] bg-white px-2 py-0.5 rounded-full border border-[#cde4d8]">
                    {Math.round(livePreview.confidence * 100)}%
                  </span>
                </div>
              )}
            </div>

            {livePreview && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[#2f4f3f]">
                <div>
                  <span className="font-semibold text-[#102a1e]">
                    {livePreview.category.subcategory}
                  </span>{" "}
                  <span className="text-[#527061]">→ {livePreview.department.department_name}</span>
                </div>

                {!taluka && livePreview.taluka && (
                  <button
                    type="button"
                    onClick={() => {
                      onChangeTaluka(livePreview.taluka);
                      if (!locality && livePreview.locality) {
                        onChangeLocality(livePreview.locality);
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-emerald-300 text-[#143d2b] font-semibold hover:bg-emerald-50 transition-colors cursor-pointer"
                  >
                    <MapPin className="w-3 h-3" aria-hidden="true" />
                    {t.applyLocationHint}:{" "}
                    {livePreview.locality
                      ? `${livePreview.locality}, ${livePreview.taluka}`
                      : livePreview.taluka}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* Demo Sample Inputs */}
        <div className="pt-2 border-t border-[#e8f5ee]">
          <button
            type="button"
            onClick={() => setShowDemoSamples((v) => !v)}
            aria-expanded={showDemoSamples}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#143d2b] hover:text-emerald-800 transition-colors cursor-pointer"
          >
            {showDemoSamples ? (
              <ChevronUp className="w-4 h-4" aria-hidden="true" />
            ) : (
              <ChevronDown className="w-4 h-4" aria-hidden="true" />
            )}
            <span>{t.demoSamplesToggle}</span>
          </button>

          {showDemoSamples && (
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2.5 animate-fade-slide-up">
              {demoSamples.map((sample) => {
                const Icon = sample.icon;
                const isSelected = complaintText === sample.text;
                return (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      onChangeLang(sample.langCode);
                      onChangeComplaintText(sample.text);
                      onChangeTaluka(sample.taluka);
                      onChangeLocality(sample.locality);
                    }}
                    className={`text-left p-3 rounded-xl border transition-all duration-150 cursor-pointer ${sample.tone} ${
                      isSelected ? "ring-2 ring-[#143d2b] shadow-sm" : "hover:shadow-sm"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold text-xs">
                        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{sample.title}</span>
                      </div>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-black/5">
                        {sample.langBadge}
                      </span>
                    </div>
                    <div className="text-[11px] opacity-80 mt-1 line-clamp-1">{sample.snippet}</div>
                    <div className="text-[10px] font-semibold opacity-70 mt-1">
                      {sample.categoryHint}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* STEP 2 – Select Complaint Location */}
      <div className="bg-white rounded-2xl border border-[#cde4d8] p-5 sm:p-6 shadow-sm space-y-4 transition-shadow hover:shadow-md">
        <div className="flex items-start gap-3">
          <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-[#143d2b] text-white text-[11px] font-bold tracking-wide shrink-0 mt-0.5">
            {t.stepBadgePrefix} 2
          </span>
          <div>
            <h2 className="text-base font-bold text-[#102a1e]">
              {t.step2Title.replace(/^\d+\.\s*/, "")}
            </h2>
            <p className="text-xs text-[#527061] mt-0.5">{t.step2Subtitle}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="citizen-taluka"
              className="block text-xs font-semibold text-[#2f4f3f] mb-1.5"
            >
              {t.talukaLabel}
            </label>
            <div className="relative">
              <MapPin
                className="w-4 h-4 text-[#527061] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <select
                id="citizen-taluka"
                value={taluka}
                onChange={(e) => onChangeTaluka(e.target.value)}
                className="w-full rounded-xl border border-[#cde4d8] bg-[#f8fcfa] pl-10 pr-3.5 py-2.5 text-sm text-[#102a1e] transition-all focus:bg-white focus:border-[#143d2b] focus:ring-4 focus:ring-emerald-600/10 focus:outline-none"
              >
                <option value="">{t.talukaAutoOption}</option>
                {talukas.map((tk) => (
                  <option key={tk} value={tk}>
                    {tk}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="citizen-locality"
              className="block text-xs font-semibold text-[#2f4f3f] mb-1.5"
            >
              {t.localityLabel}
            </label>
            <div className="relative">
              <Navigation
                className="w-4 h-4 text-[#527061] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="citizen-locality"
                type="text"
                value={locality}
                onChange={(e) => onChangeLocality(e.target.value)}
                placeholder={t.localityPlaceholder}
                className="w-full rounded-xl border border-[#cde4d8] bg-[#f8fcfa] pl-10 pr-3.5 py-2.5 text-sm text-[#102a1e] placeholder:text-[#739182] transition-all focus:bg-white focus:border-[#143d2b] focus:ring-4 focus:ring-emerald-600/10 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Helpful Location Validation / Guidance */}
        {taluka && locality.trim() ? (
          <div className="flex items-center gap-1.5 text-xs font-medium text-emerald-800">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              Location ready: {locality.trim()}, {taluka} Taluka
            </span>
          </div>
        ) : locality.trim() && !taluka ? (
          <div className="flex items-center gap-1.5 text-xs text-amber-800 bg-amber-50/70 border border-amber-200 rounded-lg px-3 py-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Select a Taluka or leave blank for AI detection from your description.</span>
          </div>
        ) : (
          <p className="text-[11px] text-[#527061]">{t.locationTip}</p>
        )}
      </div>

      {/* STEP 3 – Contact Details and Evidence */}
      <div className="bg-white rounded-2xl border border-[#cde4d8] p-5 sm:p-6 shadow-sm space-y-5 transition-shadow hover:shadow-md">
        <div className="flex items-start gap-3">
          <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-lg bg-[#143d2b] text-white text-[11px] font-bold tracking-wide shrink-0 mt-0.5">
            {t.stepBadgePrefix} 3
          </span>
          <div>
            <h2 className="text-base font-bold text-[#102a1e]">
              {t.step3Title.replace(/^\d+\.\s*/, "")}
            </h2>
            <p className="text-xs text-[#527061] mt-0.5">{t.step3Subtitle}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="citizen-name"
              className="block text-xs font-semibold text-[#2f4f3f] mb-1.5"
            >
              {t.nameLabel}
            </label>
            <div className="relative">
              <User
                className="w-4 h-4 text-[#527061] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="citizen-name"
                type="text"
                value={citizenName}
                onChange={(e) => onChangeCitizenName(e.target.value)}
                placeholder={t.namePlaceholder}
                className="w-full rounded-xl border border-[#cde4d8] bg-[#f8fcfa] pl-10 pr-3.5 py-2.5 text-sm text-[#102a1e] placeholder:text-[#739182] transition-all focus:bg-white focus:border-[#143d2b] focus:ring-4 focus:ring-emerald-600/10 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="citizen-contact"
              className="block text-xs font-semibold text-[#2f4f3f] mb-1.5"
            >
              {t.contactLabel}
            </label>
            <div className="relative">
              {citizenContact.includes("@") ? (
                <Mail
                  className="w-4 h-4 text-[#527061] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
              ) : (
                <Phone
                  className="w-4 h-4 text-[#527061] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
              )}
              <input
                id="citizen-contact"
                type="text"
                value={citizenContact}
                onChange={(e) => onChangeCitizenContact(e.target.value)}
                onBlur={() => setContactTouched(true)}
                placeholder={t.contactPlaceholder}
                aria-invalid={contactTouched && !contactValidation.valid}
                className={`w-full rounded-xl border pl-10 pr-3.5 py-2.5 text-sm text-[#102a1e] placeholder:text-[#739182] transition-all focus:bg-white focus:ring-4 focus:outline-none ${
                  contactTouched && !contactValidation.valid
                    ? "border-rose-400 bg-rose-50/40 focus:border-rose-600 focus:ring-rose-500/10"
                    : "border-[#cde4d8] bg-[#f8fcfa] focus:border-[#143d2b] focus:ring-emerald-600/10"
                }`}
              />
            </div>

            {citizenContact.trim() && (
              <div className="mt-1.5 text-xs">
                {contactValidation.valid ? (
                  <span className="inline-flex items-center gap-1 text-emerald-800 font-medium">
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    {contactValidation.kind === "email"
                      ? t.contactValidEmail
                      : t.contactValidPhone}
                  </span>
                ) : contactTouched ? (
                  <span className="inline-flex items-center gap-1 text-rose-700 font-medium">
                    <AlertCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    {t.contactInvalidError}
                  </span>
                ) : null}
              </div>
            )}
          </div>
        </div>

        {/* File Upload Dropzone */}
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold text-[#2f4f3f]">{t.attachLabel}</span>
            <span className="text-[11px] text-[#527061]">{t.uploadRestrictions}</span>
          </div>

          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              handleIncomingFiles(e.dataTransfer.files);
            }}
            onClick={() => fileInputRef.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            role="button"
            tabIndex={0}
            aria-label={t.attachLabel}
            className={`rounded-2xl border-2 border-dashed px-4 py-6 text-center transition-all cursor-pointer ${
              dragActive
                ? "border-[#143d2b] bg-[#e8f5ee] scale-[1.005]"
                : "border-[#a3d1ba] bg-[#f8fcfa] hover:bg-[#e8f5ee]/70 hover:border-[#143d2b]"
            }`}
          >
            <div className="mx-auto w-10 h-10 rounded-xl bg-white border border-[#cde4d8] flex items-center justify-center text-[#143d2b] shadow-xs mb-2.5">
              <Upload className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="text-xs sm:text-sm font-semibold text-[#102a1e]">{t.uploadHint}</div>
            <div className="text-[11px] text-[#527061] mt-1">{t.uploadRestrictions}</div>

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
              className="hidden"
              onChange={(e) => {
                if (e.target.files) {
                  handleIncomingFiles(e.target.files);
                }
                e.target.value = "";
              }}
            />
          </div>

          {fileError && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{fileError}</span>
            </div>
          )}

          {/* Selected Attachment Previews */}
          {files.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {files.map((file, idx) => {
                const imgUrl = previewUrls[idx];
                return (
                  <div
                    key={`${file.name}-${file.size}-${idx}`}
                    className="flex items-center justify-between gap-3 rounded-xl border border-[#cde4d8] bg-[#f4f9f6] p-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {imgUrl ? (
                        <img
                          src={imgUrl}
                          alt={file.name}
                          className="w-11 h-11 rounded-lg object-cover border border-[#cde4d8] shrink-0 bg-white"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-lg bg-white border border-[#cde4d8] flex items-center justify-center text-rose-700 shrink-0">
                          <FileText className="w-5 h-5" aria-hidden="true" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#102a1e] truncate">
                          {file.name}
                        </div>
                        <div className="text-[11px] text-[#527061]">
                          {formatBytes(file.size)} •{" "}
                          {file.type === "application/pdf" ? "PDF" : "Image"}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => removeFile(idx)}
                      aria-label={`Remove ${file.name}`}
                      className="p-1.5 rounded-lg text-[#527061] hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Form Error Banner */}
      {submitError && (
        <div
          role="alert"
          className="rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-sm px-4 py-3 flex items-start gap-2.5 shadow-xs"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      )}

      {/* Loading Skeleton while AI structures the complaint */}
      {analyzing && (
        <div
          aria-live="polite"
          className="rounded-2xl border border-[#cde4d8] bg-white p-5 space-y-3 animate-pulse"
        >
          <div className="flex items-center justify-between">
            <div className="h-4 w-48 rounded bg-[#e8f5ee]" />
            <div className="h-5 w-24 rounded-full bg-[#e8f5ee]" />
          </div>
          <div className="h-3 w-full rounded bg-[#f4f9f6]" />
          <div className="h-3 w-4/5 rounded bg-[#f4f9f6]" />
          <div className="grid grid-cols-2 gap-3 pt-2">
            <div className="h-12 rounded-xl bg-[#f4f9f6]" />
            <div className="h-12 rounded-xl bg-[#f4f9f6]" />
          </div>
        </div>
      )}

      {/* Primary Review & Structure CTA */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <button
          type="submit"
          disabled={analyzing}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-xl bg-gradient-to-r from-[#143d2b] to-[#1e573e] hover:from-[#194b35] hover:to-[#24684a] text-white text-sm font-bold shadow-md shadow-emerald-950/15 hover:shadow-lg hover:-translate-y-0.5 transition-all duration-200 disabled:opacity-60 disabled:pointer-events-none cursor-pointer"
        >
          {analyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>{t.analyzingBtn}</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 text-emerald-200" aria-hidden="true" />
              <span>{t.analyzeBtn}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </>
          )}
        </button>

        <span className="text-xs text-[#527061]">
          Step 2 lets you review &amp; edit everything before final submission.
        </span>
      </div>
    </form>
  );
}

