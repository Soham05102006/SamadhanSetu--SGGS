"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Droplets,
  Eraser,
  FileText,
  Layers,
  Loader2,
  Mail,
  MapPin,
  Mic,
  MicOff,
  Navigation,
  Phone,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  User,
  Zap,
} from "lucide-react";
import { PriorityBadge } from "@/components/Badges";
import { AiImageDetectionCard } from "@/components/citizen/AiImageDetectionCard";
import { formatLocalizedNumber, toLocalizedDigits, type LangCode, type UI_COPY } from "@/lib/i18n";
import dynamic from "next/dynamic";
import type { SelectedGisLocation } from "@/components/citizen/NandedLocationPicker";
import { DEFAULT_SUPPORTED_CITIES, type SupportedCityConfig } from "@/lib/locations";
import { guardFormKeyDown, shouldSubmitOnEnter } from "@/lib/keyboard";
import { PillToggle } from "@/components/ui/PillToggle";
import type { AnalyzedDetectionItem, AnalyzedImagePayload } from "@/components/citizen/AiImageComplaintPanel";
import type {
  PolicyCategoryInput,
  PolicyFieldInput,
  PolicyLocalRuleInput,
} from "@/lib/policy-engine/policy-types";

export interface ActivePolicyClientPayload {
  version: {
    version_id: string;
    version_name: string;
    activated_at: string | null;
    checksum: string;
  };
  departments: Array<{
    department_id: string;
    department_name: string;
    service_scope: string;
  }>;
  categories: PolicyCategoryInput[];
  fields: PolicyFieldInput[];
  localRules: PolicyLocalRuleInput[];
}

const NandedLocationPicker = dynamic(
  () => import("@/components/citizen/NandedLocationPicker").then((m) => m.NandedLocationPicker),
  { ssr: false, loading: () => <div className="h-[240px] rounded-lg bg-[#FDF8F3] border border-[#E9DDD0] animate-pulse" /> }
);
import type { CategoryRecord, TriagePreviewResult } from "@/lib/types";

type CopyType = (typeof UI_COPY)["en"];

const MAX_FILES = 5;
const MAX_FILE_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"]);
const ALLOWED_EXTENSIONS = /\.(jpe?g|png|webp|pdf)$/i;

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
  supportedCities?: SupportedCityConfig[];
  categories: CategoryRecord[];
  overrideCategoryId: string;
  onChangeOverrideCategoryId: (val: string) => void;
  complaintText: string;
  onChangeComplaintText: (val: string) => void;
  taluka: string;
  onChangeTaluka: (val: string) => void;
  locality: string;
  onChangeLocality: (val: string) => void;
  selectedGisLocation?: SelectedGisLocation | null;
  onSelectGisLocation?: (loc: SelectedGisLocation) => void;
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
  activePolicy?: ActivePolicyClientPayload | null;
  policyAnswers?: Record<string, unknown>;
  onChangePolicyAnswers?: (next: Record<string, unknown>) => void;
  policyConflictNotice?: {
    message: string;
    highlightedFields: string[];
  } | null;
  onSubmitAnalyze: (e: React.FormEvent) => void;
}

function getFileKey(file: File): string {
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function isImageFile(file: File): boolean {
  return file.type.startsWith("image/") || /\.(jpe?g|png|webp)$/i.test(file.name);
}

const MATCH_STOP_WORDS = new Set([
  "the", "and", "for", "with", "this", "that", "from", "near", "here", "there",
  "have", "has", "been", "not", "are", "was", "were", "issue", "problem", "complaint",
]);

function evaluateImageComplaintMatch(
  payload: AnalyzedImagePayload,
  complaintText: string,
  activeCategoryId: string,
  activeDepartmentId: string
): {
  status: "no_issue" | "detected_no_context" | "matched" | "mismatch";
  primaryDetection: AnalyzedDetectionItem | null;
} {
  if (!payload.detections || payload.detections.length === 0) {
    return { status: "no_issue", primaryDetection: null };
  }
  const primaryDetection = payload.detections[0];
  const trimmedText = complaintText.trim();
  const hasContext = trimmedText.length >= 5 || Boolean(activeCategoryId);
  if (!hasContext) {
    return { status: "detected_no_context", primaryDetection };
  }

  const categoryMatch = Boolean(
    activeCategoryId &&
      payload.detections.some((d) => d.mapped_category_id === activeCategoryId)
  );
  const departmentMatch = Boolean(
    activeDepartmentId &&
      payload.detections.some((d) => d.mapped_department_id === activeDepartmentId)
  );

  const tokens = trimmedText
    .toLowerCase()
    .split(/[^a-z0-9\u0900-\u097f]+/i)
    .filter((tok) => tok.length >= 3 && !MATCH_STOP_WORDS.has(tok));
  const detectionHaystack = [
    payload.image.summary,
    ...payload.detections.flatMap((d) => [
      d.issue_name,
      d.category,
      d.category_key,
      d.description,
      d.department,
      d.mapped_department_name,
    ]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  const keywordMatch = tokens.some((tok) => detectionHaystack.includes(tok));

  if (categoryMatch || departmentMatch || keywordMatch) {
    return { status: "matched", primaryDetection };
  }
  return { status: "mismatch", primaryDetection };
}

export function SubmitComplaintForm({
  t,
  lang,
  onChangeLang,
  talukas,
  supportedCities = DEFAULT_SUPPORTED_CITIES,
  categories,
  overrideCategoryId,
  onChangeOverrideCategoryId,
  complaintText,
  onChangeComplaintText,
  taluka,
  onChangeTaluka,
  locality,
  onChangeLocality,
  selectedGisLocation,
  onSelectGisLocation,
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
  activePolicy,
  policyAnswers = {},
  onChangePolicyAnswers,
  policyConflictNotice,
  onSubmitAnalyze,
}: SubmitComplaintFormProps) {
  const [selectedCity, setSelectedCity] = useState<string>(() => {
    if (taluka) {
      const found = supportedCities.find(
        (c) =>
          c.city.toLowerCase() === taluka.toLowerCase() ||
          c.talukas.some((tk) => tk.toLowerCase() === taluka.toLowerCase())
      );
      if (found) return found.city;
    }
    return supportedCities[0]?.city ?? "Nanded";
  });

  const activeCityConfig = useMemo(
    () => supportedCities.find((c) => c.city === selectedCity) ?? supportedCities[0],
    [supportedCities, selectedCity]
  );

  const cityTalukas = useMemo(() => {
    const list = activeCityConfig?.talukas?.length ? activeCityConfig.talukas : talukas;
    return [...list].sort((a, b) => a.localeCompare(b));
  }, [activeCityConfig, talukas]);
  const [showDemoSamples, setShowDemoSamples] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [contactTouched, setContactTouched] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [imageAnalyses, setImageAnalyses] = useState<
    Record<
      string,
      {
        status: "analyzing" | "done" | "error";
        payload?: AnalyzedImagePayload;
        error?: string;
        authRequired?: boolean;
      }
    >
  >({});
  const inFlightKeysRef = useRef<Set<string>>(new Set());
  const complaintHintRef = useRef(complaintText);
  complaintHintRef.current = complaintText;

  const activeCategoryId = overrideCategoryId || livePreview?.category.category_id || "";
  const activeCategoryObj = useMemo(
    () => categories.find((c) => c.category_id === activeCategoryId),
    [categories, activeCategoryId]
  );
  const activeDepartmentId =
    activeCategoryObj?.responsible_department_id ||
    livePreview?.category.responsible_department_id ||
    "";

  async function analyzeStep4Image(file: File) {
    const key = getFileKey(file);
    if (inFlightKeysRef.current.has(key)) return;
    inFlightKeysRef.current.add(key);

    setImageAnalyses((prev) => ({
      ...prev,
      [key]: { status: "analyzing" },
    }));

    try {
      const form = new FormData();
      form.append("file", file);
      const hint = complaintHintRef.current.trim();
      if (hint) {
        form.append("hint", hint);
      }

      let res: Response | null = null;
      let lastFetchErr: unknown = null;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          res = await fetch("/api/complaints/image/analyze", {
            method: "POST",
            body: form,
          });
          break;
        } catch (fetchErr) {
          lastFetchErr = fetchErr;
          if (attempt === 0) {
            await new Promise((r) => setTimeout(r, 800));
          }
        }
      }
      if (!res) {
        throw lastFetchErr instanceof Error ? lastFetchErr : new Error("Network error while analyzing image.");
      }
      const rawText = await res.text();
      let data: Record<string, unknown> = {};
      if (rawText) {
        try {
          data = JSON.parse(rawText) as Record<string, unknown>;
        } catch {
          throw new Error(`Server returned invalid response (HTTP ${res.status}).`);
        }
      }
      if (!res.ok || !data.ok) {
        setImageAnalyses((prev) => ({
          ...prev,
          [key]: {
            status: "error",
            authRequired: res.status === 401,
            error: (typeof data.error === "string" && data.error) || `Unable to analyze image (HTTP ${res.status}).`,
          },
        }));
        return;
      }
      setImageAnalyses((prev) => ({
        ...prev,
        [key]: {
          status: "done",
          payload: data as unknown as AnalyzedImagePayload,
        },
      }));
    } catch (err) {
      setImageAnalyses((prev) => ({
        ...prev,
        [key]: {
          status: "error",
          error:
            err instanceof Error && err.message
              ? `Image analysis error: ${err.message}`
              : "Network error while analyzing image.",
        },
      }));
    } finally {
      inFlightKeysRef.current.delete(key);
    }
  }

  useEffect(() => {
    for (const file of files) {
      if (!isImageFile(file)) continue;
      const key = getFileKey(file);
      if (!imageAnalyses[key] && !inFlightKeysRef.current.has(key)) {
        void analyzeStep4Image(file);
      }
    }
  }, [files, imageAnalyses]);

  const contactValidation = useMemo(
    () => validateCitizenContact(citizenContact),
    [citizenContact]
  );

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
        errors.push(
          lang === "mr"
            ? `"${file.name}" समर्थित JPG, JPEG, PNG, WEBP किंवा PDF फाइल नाही.`
            : lang === "hi"
              ? `"${file.name}" समर्थित JPG, JPEG, PNG, WEBP या PDF फ़ाइल नहीं है।`
              : `"${file.name}" is not a supported JPG, JPEG, PNG, WEBP, or PDF file.`
        );
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        errors.push(
          lang === "mr"
            ? `"${file.name}" ही ${toLocalizedDigits(8, lang)} MB फाइल मर्यादेपेक्षा मोठी आहे.`
            : lang === "hi"
              ? `"${file.name}" ${toLocalizedDigits(8, lang)} MB फ़ाइल आकार सीमा से अधिक है।`
              : `"${file.name}" exceeds the 8 MB file size limit.`
        );
        continue;
      }
      if (nextFiles.length >= MAX_FILES) {
        errors.push(
          lang === "mr"
            ? `एका तक्रारीसाठी कमाल ${formatLocalizedNumber(MAX_FILES, lang)} कागदपत्रे/फोटो जोडता येतात.`
            : lang === "hi"
              ? `एक शिकायत में अधिकतम ${formatLocalizedNumber(MAX_FILES, lang)} फ़ाइलें संलग्न की जा सकती हैं।`
              : `Maximum ${MAX_FILES} attachments allowed per complaint.`
        );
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

  const blockingImageIssue = useMemo(() => {
    for (const file of files) {
      if (!isImageFile(file)) continue;
      const analysis = imageAnalyses[getFileKey(file)];
      if (!analysis || analysis.status === "analyzing") {
        return lang === "mr"
          ? "कृपया जोडलेल्या फोटोची AI तपासणी पूर्ण होईपर्यंत प्रतीक्षा करा."
          : lang === "hi"
            ? "कृपया अपलोड की गई फ़ोटो की AI जांच पूरी होने तक प्रतीक्षा करें।"
            : "Please wait until AI verification finishes for your uploaded photo(s).";
      }
      if (analysis.status === "done" && analysis.payload) {
        const match = evaluateImageComplaintMatch(
          analysis.payload,
          complaintText,
          activeCategoryId,
          activeDepartmentId
        );
        if (match.status === "no_issue") {
          return lang === "mr"
            ? `"${file.name}" मध्ये कोणतीही नागरी समस्या आढळली नाही. कृपया संबंधित फोटो जोडा किंवा हा फोटो काढा.`
            : lang === "hi"
              ? `"${file.name}" में कोई नागरिक समस्या नहीं मिली। कृपया समस्या से जुड़ी फ़ोटो लगाएं या इस फ़ोटो को हटाएं।`
              : `No civic issue detected in "${file.name}". Please upload a valid issue photo or remove this unrelated image to submit.`;
        }
        if (match.status === "mismatch") {
          return lang === "mr"
            ? `"${file.name}" तक्रारीशी जुळत नाही. कृपया जुळणारा फोटो जोडा, फोटो काढा किंवा फोटोनुसार श्रेणी निवडा.`
            : lang === "hi"
              ? `"${file.name}" आपकी शिकायत से मेल नहीं खाती। कृपया सही फ़ोटो लगाएं, इसे हटाएं या पहचानी गई श्रेणी चुनें।`
              : `"${file.name}" does not match your complaint. Please remove/replace it or switch to the detected category to submit.`;
        }
      }
    }
    return null;
  }, [files, imageAnalyses, complaintText, activeCategoryId, activeDepartmentId, lang]);

  function handleFormSubmit(e: React.FormEvent) {
    e.preventDefault();
    setContactTouched(true);
    if (!contactValidation.valid) return;
    if (blockingImageIssue) {
      setFileError(blockingImageIssue);
      return;
    }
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
      tone: "bg-[#FFFDFB] border-[#E9DDD0] hover:border-[#C24A18] text-[#15110E]",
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
      tone: "bg-[#FFFDFB] border-[#E9DDD0] hover:border-[#C24A18] text-[#15110E]",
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
    <form
      onSubmit={handleFormSubmit}
      onKeyDown={(e) => guardFormKeyDown(e, analyzing)}
      className="space-y-5"
      noValidate
    >
      {/* STEP 1 – Select Grievance Category (Optional / AI Auto-Detect) */}
      <div className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-5 sm:p-6 shadow-2xs space-y-3">
        <div className="flex items-start gap-3">
          <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-md bg-[#C24A18] text-white text-[11px] font-bold tracking-wide shrink-0 mt-0.5">
            {t.stepBadgePrefix} {toLocalizedDigits(1, lang)}
          </span>
          <div>
            <label
              htmlFor="citizen-category-select"
              className="text-base font-bold text-[#15110E] block"
            >
              {lang === "mr"
                ? "तक्रार श्रेणी निवडा"
                : lang === "hi"
                  ? "शिकायत श्रेणी चुनें"
                  : "Select Grievance Category"}
            </label>
            <p className="text-xs text-[#6B615A] mt-0.5">
              {lang === "mr"
                ? "AI स्वयंचलित ओळखीवर ठेवा किंवा ३० अधिकृत श्रेणी मास्टर नियमांमधून थेट श्रेणी निवडा."
                : lang === "hi"
                  ? "AI स्वतः पहचान पर रखें या 30 आधिकारिक श्रेणी मास्टर नियमों में से कोई श्रेणी चुनें।"
                  : "Leave on AI Auto-Detect or select a specific category directly from the 30 official Category Master rules."}
            </p>
          </div>
        </div>

        <div className="relative">
          <Layers
            className="w-4 h-4 text-[#6B615A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <select
            id="citizen-category-select"
            value={overrideCategoryId}
            onChange={(e) => onChangeOverrideCategoryId(e.target.value)}
            className="w-full rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] pl-10 pr-3.5 py-2.5 text-sm text-[#15110E] transition-all focus:bg-[#FFFDFB] focus:border-[#C24A18] focus:ring-4 focus:ring-[#C24A18]/10 focus:outline-none"
          >
            <option value="">
              {lang === "mr"
                ? "समाधानसेतू AI द्वारे स्वयंचलित श्रेणी ओळखा (शिफारस केलेले)"
                : lang === "hi"
                  ? "समाधानसेतु AI द्वारा श्रेणी स्वतः पहचानें (अनुशंसित)"
                  : "Auto-detect category using SamadhanSetu AI (Recommended)"}
            </option>
            {categories.map((c) => (
              <option key={c.category_id} value={c.category_id}>
                {c.category_id}: {c.category} — {c.subcategory} (
                {lang === "mr"
                  ? `${toLocalizedDigits(c.sla_days, lang)} दिवस SLA`
                  : lang === "hi"
                    ? `${toLocalizedDigits(c.sla_days, lang)} दिन SLA`
                    : `${c.sla_days}d SLA`}
                )
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* STEP 2 – Describe Your Issue */}
      <div className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-5 sm:p-6 shadow-2xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-md bg-[#C24A18] text-white text-[11px] font-bold tracking-wide shrink-0 mt-0.5">
              {t.stepBadgePrefix} {toLocalizedDigits(2, lang)}
            </span>
            <div>
              <label
                htmlFor="citizen-complaint-text"
                className="text-base font-bold text-[#15110E] block"
              >
                {t.step1Title.replace(/^\d+\.\s*/, "")}
              </label>
              <p className="text-xs text-[#6B615A] mt-0.5">{t.step1Subtitle}</p>
            </div>
          </div>

          <div className="shrink-0">
            {voiceSupported ? (
              <button
                type="button"
                onClick={onToggleVoice}
                aria-pressed={listening}
                className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                  listening
                    ? "bg-rose-50 text-rose-800 border-rose-300 ring-2 ring-rose-200"
                    : "bg-[#FDF8F3] text-[#C24A18] border-[#E9DDD0] hover:bg-[#F7ECDF]"
                }`}
              >
                {listening ? (
                  <>
                    <MicOff className="w-4 h-4 animate-pulse" aria-hidden="true" />
                    <span>{t.voiceStop}</span>
                  </>
                ) : (
                  <>
                    <Mic className="w-4 h-4 text-[#C24A18]" aria-hidden="true" />
                    <span>{t.voiceStart}</span>
                  </>
                )}
              </button>
            ) : (
              <span className="inline-block text-[11px] text-[#6B615A] bg-[#FBF4EC] px-2.5 py-1.5 rounded-lg border border-[#E9DDD0]">
                {t.voiceUnsupported}
              </span>
            )}
          </div>
        </div>

        {voiceNotice && (
          <div
            role="status"
            className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs text-amber-900 flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>{voiceNotice}</span>
          </div>
        )}

        <div className="relative">
          <textarea
            id="citizen-complaint-text"
            required
            rows={5}
            maxLength={2000}
            value={complaintText}
            onChange={(e) => onChangeComplaintText(e.target.value)}
            onKeyDown={(e) => {
              if (shouldSubmitOnEnter(e, { multiline: true, busy: analyzing })) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder={t.complaintPlaceholder}
            className="w-full min-h-[132px] rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] px-4 py-3 text-sm text-[#15110E] placeholder:text-slate-400 transition-all focus:bg-[#FFFDFB] focus:border-[#C24A18] focus:ring-4 focus:ring-[#C24A18]/10 focus:outline-none"
          />

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              {trimmedLen > 0 && trimmedLen < 15 ? (
                <span className="text-amber-700 font-medium">{t.minCharsHint}</span>
              ) : trimmedLen >= 15 ? (
                <span className="inline-flex items-center gap-1 text-[#2F6B4F] font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                  {lang === "mr"
                    ? "सविस्तर वर्णन तयार आहे"
                    : lang === "hi"
                      ? "विस्तृत विवरण तैयार है"
                      : "Detailed description ready"}
                </span>
              ) : (
                <span className="text-[#6B615A]">{t.minCharsHint}</span>
              )}
            </div>

            <div className="flex items-center gap-3">
              {complaintText.length > 0 && (
                <button
                  type="button"
                  onClick={() => onChangeComplaintText("")}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#6B615A] hover:text-rose-700 transition-colors cursor-pointer"
                >
                  <Eraser className="w-3.5 h-3.5" aria-hidden="true" />
                  {t.clearTextBtn}
                </button>
              )}
              <span
                className={`font-mono text-[11px] tabular-nums ${
                  charCount > 1800 ? "text-amber-700 font-semibold" : "text-[#6B615A]"
                }`}
              >
                {formatLocalizedNumber(charCount, lang)} / {formatLocalizedNumber(2000, lang)} {t.charCountSuffix}
              </span>
            </div>
          </div>
        </div>

        {(analyzingLive || livePreview) && (
          <div className="rounded-lg bg-[#FCEEE5]/60 border border-[#E8D7C3] px-3.5 py-3 text-xs space-y-2 animate-fade-slide-up">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-1.5 font-bold text-[#C24A18]">
                {analyzingLive ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C24A18]" aria-hidden="true" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
                )}
                <span>{t.liveAiBadge}</span>
              </div>
              {livePreview && (
                <div className="flex items-center gap-2">
                  <PriorityBadge priority={livePreview.priority} />
                  <span className="text-[11px] font-semibold text-[#C24A18] bg-[#FFFDFB] px-2 py-0.5 rounded border border-[#E8D7C3]">
                    {formatLocalizedNumber(Math.round(livePreview.confidence * 100), lang)}%
                  </span>
                </div>
              )}
            </div>

            {livePreview && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-[#2B2420]">
                <div>
                  <span className="font-semibold text-[#15110E]">
                    {livePreview.category.subcategory}
                  </span>{" "}
                  <span className="text-[#6B615A]">→ {livePreview.department.department_name}</span>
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
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#FFFDFB] border border-blue-300 text-[#C24A18] font-semibold hover:bg-[#FCEEE5] transition-colors cursor-pointer"
                  >
                    <MapPin className="w-3 h-3 text-[#C24A18]" aria-hidden="true" />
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

        <div className="pt-2 border-t border-[#EFE5DA]">
          <button
            type="button"
            onClick={() => setShowDemoSamples((v) => !v)}
            aria-expanded={showDemoSamples}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C24A18] hover:underline cursor-pointer"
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
                      onChangeOverrideCategoryId("");
                    }}
                    className={`text-left p-3 rounded-lg border transition-all cursor-pointer ${sample.tone} ${
                      isSelected ? "ring-2 ring-[#C24A18] shadow-xs" : "hover:shadow-2xs"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-bold text-xs">
                        <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        <span>{sample.title}</span>
                      </div>
                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-[#F7ECDF] text-[#C24A18]">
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

      {/* STEP 3 – Select District, Taluka, and Locality */}
      <div className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-5 sm:p-6 shadow-2xs space-y-4">
        <div className="flex items-start gap-3">
          <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-md bg-[#C24A18] text-white text-[11px] font-bold tracking-wide shrink-0 mt-0.5">
            {t.stepBadgePrefix} {toLocalizedDigits(3, lang)}
          </span>
          <div>
            <h2 className="font-serif text-base font-bold text-[#15110E]">
              {lang === "mr"
                ? "जिल्हा, तालुका आणि परिसर निवडा"
                : lang === "hi"
                  ? "जिला, तालुका और क्षेत्र चुनें"
                  : "Select District, Taluka & Locality"}
            </h2>
            <p className="text-xs text-[#6B615A] mt-0.5">{t.step2Subtitle}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label
              htmlFor="citizen-district"
              className="block text-xs font-semibold text-[#2B2420] mb-1.5"
            >
              {lang === "mr"
                ? "शहर / जिल्हा"
                : lang === "hi"
                  ? "शहर / जिला"
                  : "City / District"}
            </label>
            <div className="relative">
              <Building2
                className="w-4 h-4 text-[#6B615A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <select
                id="citizen-district"
                value={selectedCity}
                onChange={(e) => {
                  const nextCity = e.target.value;
                  setSelectedCity(nextCity);
                  const cfg = supportedCities.find((c) => c.city === nextCity);
                  if (cfg && taluka && !cfg.talukas.includes(taluka)) {
                    onChangeTaluka(cfg.city);
                  }
                }}
                className="w-full rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] pl-10 pr-3.5 py-2.5 text-sm font-medium text-[#15110E] transition-all focus:bg-[#FFFDFB] focus:border-[#C24A18] focus:ring-4 focus:ring-[#C24A18]/10 focus:outline-none"
              >
                {supportedCities.map((c) => (
                  <option key={c.city} value={c.city}>
                    {c.city} ({c.district ?? c.city})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label
              htmlFor="citizen-taluka"
              className="block text-xs font-semibold text-[#2B2420] mb-1.5"
            >
              {t.talukaLabel}
            </label>
            <div className="relative">
              <MapPin
                className="w-4 h-4 text-[#6B615A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <select
                id="citizen-taluka"
                value={taluka}
                onChange={(e) => onChangeTaluka(e.target.value)}
                className="w-full rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] pl-10 pr-3.5 py-2.5 text-sm text-[#15110E] transition-all focus:bg-[#FFFDFB] focus:border-[#C24A18] focus:ring-4 focus:ring-[#C24A18]/10 focus:outline-none"
              >
                <option value="">{t.talukaAutoOption}</option>
                {cityTalukas.map((tk) => (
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
              className="block text-xs font-semibold text-[#2B2420] mb-1.5"
            >
              {t.localityLabel}
            </label>
            <div className="relative">
              <Navigation
                className="w-4 h-4 text-[#6B615A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="citizen-locality"
                type="text"
                value={locality}
                onChange={(e) => onChangeLocality(e.target.value)}
                placeholder={t.localityPlaceholder}
                className="w-full rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] pl-10 pr-3.5 py-2.5 text-sm text-[#15110E] placeholder:text-slate-400 transition-all focus:bg-[#FFFDFB] focus:border-[#C24A18] focus:ring-4 focus:ring-[#C24A18]/10 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {taluka && locality.trim() ? (
          <div className="flex items-center gap-1.5 text-xs font-medium text-[#2F6B4F]">
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {lang === "mr"
                ? `ठिकाण निश्चित झाले: ${locality.trim()}, तालुका ${taluka}, ${selectedCity}`
                : lang === "hi"
                  ? `स्थान तैयार: ${locality.trim()}, ${taluka} तालुका, ${selectedCity}`
                  : `Location ready: ${locality.trim()}, ${taluka} Taluka, ${selectedCity}`}
            </span>
          </div>
        ) : locality.trim() && !taluka ? (
          <div className="flex items-center gap-1.5 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {lang === "mr"
                ? "तालुका निवडा किंवा तुमच्या वर्णनातून AI ओळखण्यासाठी रिकामा ठेवा."
                : lang === "hi"
                  ? "तालुका चुनें या अपने विवरण से AI पहचान के लिए खाली छोड़ें।"
                  : "Select a Taluka or leave blank for AI detection from your description."}
            </span>
          </div>
        ) : (
          <p className="text-[11px] text-[#6B615A]">{t.locationTip}</p>
        )}

        {onSelectGisLocation && (
          <NandedLocationPicker
            value={selectedGisLocation}
            selectedCity={selectedCity}
            supportedCities={supportedCities}
            onConfirm={(loc) => {
              onSelectGisLocation(loc);
              if (!taluka) onChangeTaluka(selectedCity || "Nanded");
              if (!locality.trim()) onChangeLocality(loc.resolvedAddress);
            }}
          />
        )}
      </div>

      {/* STEP 4 – Contact Details & Evidence */}
      <div className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-5 sm:p-6 shadow-2xs space-y-5">
        <div className="flex items-start gap-3">
          <span className="inline-flex items-center justify-center px-2.5 py-1 rounded-md bg-[#C24A18] text-white text-[11px] font-bold tracking-wide shrink-0 mt-0.5">
            {t.stepBadgePrefix} {toLocalizedDigits(4, lang)}
          </span>
          <div>
            <h2 className="font-serif text-base font-bold text-[#15110E]">
              {t.step3Title.replace(/^\d+\.\s*/, "")}
            </h2>
            <p className="text-xs text-[#6B615A] mt-0.5">{t.step3Subtitle}</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="citizen-name"
              className="block text-xs font-semibold text-[#2B2420] mb-1.5"
            >
              {t.nameLabel}
            </label>
            <div className="relative">
              <User
                className="w-4 h-4 text-[#6B615A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                id="citizen-name"
                type="text"
                value={citizenName}
                onChange={(e) => onChangeCitizenName(e.target.value)}
                placeholder={t.namePlaceholder}
                className="w-full rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] pl-10 pr-3.5 py-2.5 text-sm text-[#15110E] placeholder:text-slate-400 transition-all focus:bg-[#FFFDFB] focus:border-[#C24A18] focus:ring-4 focus:ring-[#C24A18]/10 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="citizen-contact"
              className="block text-xs font-semibold text-[#2B2420] mb-1.5"
            >
              {t.contactLabel}
            </label>
            <div className="relative">
              {citizenContact.includes("@") ? (
                <Mail
                  className="w-4 h-4 text-[#6B615A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
              ) : (
                <Phone
                  className="w-4 h-4 text-[#6B615A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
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
                className={`w-full rounded-lg border pl-10 pr-3.5 py-2.5 text-sm text-[#15110E] placeholder:text-slate-400 transition-all focus:bg-[#FFFDFB] focus:ring-4 focus:outline-none ${
                  contactTouched && !contactValidation.valid
                    ? "border-rose-400 bg-rose-50/40 focus:border-rose-600 focus:ring-rose-500/10"
                    : "border-[#E9DDD0] bg-[#FDF8F3] focus:border-[#C24A18] focus:ring-[#C24A18]/10"
                }`}
              />
            </div>

            {citizenContact.trim() && (
              <div className="mt-1.5 text-xs">
                {contactValidation.valid ? (
                  <span className="inline-flex items-center gap-1 text-[#2F6B4F] font-medium">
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
            <span className="text-xs font-semibold text-[#2B2420]">{t.attachLabel}</span>
            <span className="text-[11px] text-[#6B615A]">{t.uploadRestrictions}</span>
          </div>

          <label
            htmlFor="citizen-evidence-upload"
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
            aria-label={t.attachLabel}
            className={`block rounded-lg border-2 border-dashed px-4 py-6 text-center transition-all cursor-pointer ${
              dragActive
                ? "border-[#C24A18] bg-[#FCEEE5]/70"
                : "border-slate-300 bg-[#FDF8F3] hover:bg-[#FCEEE5]/40 hover:border-[#C24A18]"
            }`}
          >
            <div className="mx-auto w-10 h-10 rounded-lg bg-[#FFFDFB] border border-[#E9DDD0] flex items-center justify-center text-[#C24A18] shadow-2xs mb-2.5">
              <Upload className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="text-xs sm:text-sm font-semibold text-[#15110E]">{t.uploadHint}</div>
            <div className="text-[11px] text-[#6B615A] mt-1">{t.uploadRestrictions}</div>

            <input
              id="citizen-evidence-upload"
              ref={fileInputRef}
              type="file"
              multiple
              accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/jpg,image/png,image/webp,application/pdf"
              className="sr-only"
              onChange={(e) => {
                if (e.target.files) {
                  handleIncomingFiles(e.target.files);
                }
                e.target.value = "";
              }}
            />
          </label>

          {fileError && (
            <div
              role="alert"
              className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-800 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>{fileError}</span>
            </div>
          )}

          {files.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
              {files.map((file, idx) => {
                const imgUrl = previewUrls[idx];
                const fileKey = getFileKey(file);
                const analysis = isImageFile(file) ? imageAnalyses[fileKey] : undefined;
                const matchResult =
                  analysis?.status === "done" && analysis.payload
                    ? evaluateImageComplaintMatch(
                        analysis.payload,
                        complaintText,
                        activeCategoryId,
                        activeDepartmentId
                      )
                    : null;

                return (
                  <div
                    key={`${fileKey}-${idx}`}
                    className="rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] p-2.5 space-y-2"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 min-w-0">
                        {imgUrl ? (
                          <img
                            src={imgUrl}
                            alt={file.name}
                            className="w-11 h-11 rounded-md object-cover border border-[#E9DDD0] shrink-0 bg-[#FFFDFB]"
                          />
                        ) : (
                          <div className="w-11 h-11 rounded-md bg-[#FFFDFB] border border-[#E9DDD0] flex items-center justify-center text-rose-600 shrink-0">
                            <FileText className="w-5 h-5" aria-hidden="true" />
                          </div>
                        )}
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#15110E] truncate">
                            {file.name}
                          </div>
                          <div className="text-[11px] text-[#6B615A]">
                            {formatBytes(file.size)} •{" "}
                            {file.type === "application/pdf" ? "PDF" : "Image"}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        {isImageFile(file) && analysis?.status !== "analyzing" && (
                          <button
                            type="button"
                            onClick={() => void analyzeStep4Image(file)}
                            title={
                              lang === "mr"
                                ? "पुन्हा तपासा"
                                : lang === "hi"
                                  ? "फिर से जांचें"
                                  : "Re-analyze image"
                            }
                            aria-label={`Re-analyze ${file.name}`}
                            className="p-1.5 rounded-lg text-[#6B615A] hover:text-[#C24A18] hover:bg-[#FCEEE5] transition-colors cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => removeFile(idx)}
                          aria-label={`Remove ${file.name}`}
                          className="p-1.5 rounded-lg text-[#6B615A] hover:text-rose-700 hover:bg-rose-50 transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>

                    {analysis?.status === "analyzing" && (
                      <div className="flex items-center gap-1.5 rounded-md bg-[#FFFDFB] border border-[#E9DDD0] px-2.5 py-1.5 text-[11px] text-[#6B615A]">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#C24A18] shrink-0" aria-hidden="true" />
                        <span>
                          {lang === "mr"
                            ? "AI द्वारे फोटो तपासणी सुरू आहे..."
                            : lang === "hi"
                              ? "AI द्वारा फ़ोटो की जांच हो रही है..."
                              : "Detecting issue & matching with complaint..."}
                        </span>
                      </div>
                    )}

                    {analysis?.status === "error" && (
                      <div className="flex items-start gap-1.5 rounded-md bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-800">
                        <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                        <span>
                          {analysis.authRequired
                            ? lang === "mr"
                              ? "फोटो तपासणीसाठी कृपया साइन इन करा (फोटो जोडलेला राहील)."
                              : lang === "hi"
                                ? "फ़ोटो पहचान के लिए साइन इन करें (फ़ोटो अटैच रहेगा)।"
                                : "Sign in to run AI image match (photo stays attached)."
                            : analysis.error}
                        </span>
                      </div>
                    )}

                    {analysis?.status === "done" && analysis.payload && matchResult && (
                      <div className="space-y-1.5">
                        {matchResult.status === "matched" && matchResult.primaryDetection && (
                          <div className="rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-[11px] text-emerald-900 space-y-0.5">
                            <div className="flex items-center gap-1.5 font-semibold">
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" aria-hidden="true" />
                              <span>
                                {lang === "mr"
                                  ? `तक्रारीशी जुळणारा फोटो (${toLocalizedDigits(Math.round(matchResult.primaryDetection.confidence * 100), lang)}%)`
                                  : lang === "hi"
                                    ? `शिकायत से मेल खाती फ़ोटो (${toLocalizedDigits(Math.round(matchResult.primaryDetection.confidence * 100), lang)}%)`
                                    : `Matches complaint (${Math.round(matchResult.primaryDetection.confidence * 100)}% confidence)`}
                              </span>
                            </div>
                            <div className="text-emerald-800">
                              {matchResult.primaryDetection.issue_name} • {matchResult.primaryDetection.mapped_department_name || matchResult.primaryDetection.department}
                            </div>
                          </div>
                        )}

                        {matchResult.status === "mismatch" && matchResult.primaryDetection && (
                          <div className="rounded-md bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-900 space-y-1">
                            <div className="flex items-start gap-1.5 font-semibold">
                              <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                              <span>
                                {lang === "mr"
                                  ? "फोटो तक्रारीशी जुळत नाही"
                                  : lang === "hi"
                                    ? "फ़ोटो शिकायत से मेल नहीं खाती"
                                    : "Photo does not match your complaint"}
                              </span>
                            </div>
                            <div className="text-amber-800">
                              {lang === "mr"
                                ? `आढळलेली समस्या: ${matchResult.primaryDetection.issue_name} (${matchResult.primaryDetection.mapped_department_name || matchResult.primaryDetection.department})`
                                : lang === "hi"
                                  ? `पहचानी गई समस्या: ${matchResult.primaryDetection.issue_name} (${matchResult.primaryDetection.mapped_department_name || matchResult.primaryDetection.department})`
                                  : `Detected in photo: ${matchResult.primaryDetection.issue_name} (${matchResult.primaryDetection.mapped_department_name || matchResult.primaryDetection.department})`}
                            </div>
                            {matchResult.primaryDetection.mapped_category_id && (
                              <button
                                type="button"
                                onClick={() =>
                                  onChangeOverrideCategoryId(matchResult.primaryDetection!.mapped_category_id!)
                                }
                                className="inline-flex items-center gap-1 font-semibold underline text-[#C24A18] hover:text-[#A63D12] cursor-pointer"
                              >
                                <Sparkles className="w-3 h-3" aria-hidden="true" />
                                {lang === "mr"
                                  ? "फोटोनुसार श्रेणी निवडा"
                                  : lang === "hi"
                                    ? "फ़ोटो के अनुसार श्रेणी चुनें"
                                    : "Use detected category"}
                              </button>
                            )}
                          </div>
                        )}

                        {matchResult.status === "detected_no_context" && matchResult.primaryDetection && (
                          <div className="rounded-md bg-sky-50 border border-sky-200 px-2.5 py-1.5 text-[11px] text-sky-900 space-y-1">
                            <div className="flex items-center gap-1.5 font-semibold">
                              <Sparkles className="w-3.5 h-3.5 text-sky-600 shrink-0" aria-hidden="true" />
                              <span>
                                {lang === "mr"
                                  ? `फोटोमध्ये आढळले: ${matchResult.primaryDetection.issue_name}`
                                  : lang === "hi"
                                    ? `फ़ोटो में पहचाना गया: ${matchResult.primaryDetection.issue_name}`
                                    : `Detected: ${matchResult.primaryDetection.issue_name}`}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                const textToUse =
                                  matchResult.primaryDetection!.description ||
                                  analysis.payload!.image.summary ||
                                  matchResult.primaryDetection!.issue_name;
                                if (textToUse && !complaintText.trim()) {
                                  onChangeComplaintText(textToUse);
                                }
                                if (matchResult.primaryDetection!.mapped_category_id) {
                                  onChangeOverrideCategoryId(matchResult.primaryDetection!.mapped_category_id);
                                }
                              }}
                              className="inline-flex items-center gap-1 font-semibold underline text-sky-800 hover:text-sky-950 cursor-pointer"
                            >
                              {lang === "mr"
                                ? "तक्रार तपशील फोटोवरून भरा"
                                : lang === "hi"
                                  ? "फ़ोटो से शिकायत विवरण भरें"
                                  : "Fill complaint details from photo"}
                            </button>
                          </div>
                        )}

                        {matchResult.status === "no_issue" && (
                          <div className="rounded-md bg-amber-50 border border-amber-200 px-2.5 py-1.5 text-[11px] text-amber-900 flex items-start gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>
                              {lang === "mr"
                                ? "फोटोमध्ये स्पष्ट नागरी समस्या आढळली नाही. कृपया स्पष्ट फोटो जोडा."
                                : lang === "hi"
                                  ? "फ़ोटो में कोई स्पष्ट नागरिक समस्या नहीं दिखी। कृपया स्पष्ट फ़ोटो अपलोड करें।"
                                  : "No clear civic issue detected in this photo. Please attach a clearer photo."}
                            </span>
                          </div>
                        )}

                        {(analysis.payload.image.isBlurry || analysis.payload.duplicate.duplicateDetected) && (
                          <div className="text-[10px] text-amber-700 flex flex-wrap gap-2 px-0.5">
                            {analysis.payload.image.isBlurry && (
                              <span>
                                {lang === "mr"
                                  ? "• फोटो धूसर (blurry) आहे"
                                  : lang === "hi"
                                    ? "• फ़ोटो धुंधली (blurry) है"
                                    : "• Photo appears blurry"}
                              </span>
                            )}
                            {analysis.payload.duplicate.duplicateDetected && (
                              <span>
                                {lang === "mr"
                                  ? "• ही फोटो आधीच वापरली गेली आहे"
                                  : lang === "hi"
                                    ? "• यह फ़ोटो पहले भी अपलोड की जा चुकी है"
                                    : "• Duplicate photo detected"}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {(() => {
            const firstImageIdx = files.findIndex((f) => f.type.startsWith("image/"));
            if (firstImageIdx === -1) return null;
            const imgFile = files[firstImageIdx];
            const imgUrl = previewUrls[firstImageIdx];
            if (!imgUrl) return null;
            return (
              <AiImageDetectionCard
                imageFile={imgFile}
                imagePreviewUrl={imgUrl}
                currentCategoryId={overrideCategoryId}
                onApplyCategory={(catId) => onChangeOverrideCategoryId(catId)}
              />
            );
          })()}
        </div>
      </div>

      {/* Dynamic Policy Intake Fields (E1) */}
      {(() => {
        if (!activePolicy) return null;
        const activeCatId = overrideCategoryId || livePreview?.category.category_id || "";
        const catDef = activePolicy.categories.find((c) => c.category_id === activeCatId);
        const requiredIds = catDef?.required_fields ?? [];
        const fieldDefs = requiredIds
          .map((fid) => activePolicy.fields.find((f) => f.field_id === fid))
          .filter((f): f is PolicyFieldInput => Boolean(f));
        const localMatch =
          activeCatId && taluka
            ? activePolicy.localRules.find(
                (r) =>
                  r.category_id === activeCatId &&
                  r.taluka.trim().toLowerCase() === taluka.trim().toLowerCase()
              )
            : undefined;
        const effectiveSla = localMatch?.sla_days ?? catDef?.sla_days;
        const effectiveDeptId = localMatch?.department_id ?? catDef?.responsible_department_id;
        const effectiveDeptName =
          activePolicy.departments.find((d) => d.department_id === effectiveDeptId)?.department_name ??
          catDef?.responsible_department;

        if (fieldDefs.length === 0 && !policyConflictNotice && !catDef) return null;

        return (
          <div className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-5 sm:p-6 shadow-2xs space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-[#F7ECDF] border border-[#E8D7C3] text-[10px] font-bold font-mono text-[#6B4A35]">
                    {lang === "mr" ? "धोरण" : lang === "hi" ? "नीति" : "Policy"} {activePolicy.version.version_id}
                  </span>
                  {catDef?.evidence_mode && catDef.evidence_mode !== "standard" && (
                    <span className="px-2 py-0.5 rounded bg-blue-50 border border-blue-200 text-[10px] font-semibold text-blue-800">
                      {lang === "mr" ? "पुरावा:" : lang === "hi" ? "साक्ष्य:" : "Evidence:"} {catDef.evidence_mode}
                    </span>
                  )}
                </div>
                <h3 className="font-serif text-base font-bold text-[#15110E] mt-1">
                  {lang === "mr"
                    ? "धोरणानुसार आवश्यक माहिती"
                    : lang === "hi"
                      ? "नीति के अनुसार आवश्यक विवरण"
                      : "Policy-Required Intake Details"}
                </h3>
                {catDef && effectiveDeptName && effectiveSla && (
                  <p className="text-xs text-[#6B615A] mt-0.5">
                    {lang === "mr" ? "मार्ग:" : lang === "hi" ? "विभाग:" : "Route:"}{" "}
                    <strong>{effectiveDeptName}</strong> •{" "}
                    {lang === "mr" ? "लक्ष्य SLA:" : lang === "hi" ? "लक्ष्य SLA:" : "Target SLA:"}{" "}
                    <strong>
                      {lang === "mr"
                        ? `${toLocalizedDigits(effectiveSla, lang)} दिवस`
                        : lang === "hi"
                          ? `${toLocalizedDigits(effectiveSla, lang)} दिन`
                          : `${effectiveSla} day(s)`}
                    </strong>
                    {localMatch
                      ? lang === "mr"
                        ? ` (${taluka} साठी स्थानिक नियम)`
                        : lang === "hi"
                          ? ` (${taluka} हेतु स्थानीय नियम)`
                          : ` (Local rule for ${taluka})`
                      : ""}
                  </p>
                )}
              </div>
            </div>

            {policyConflictNotice && (
              <div
                role="alert"
                className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="font-semibold">{policyConflictNotice.message}</div>
                  {policyConflictNotice.highlightedFields.length > 0 && (
                    <div className="mt-1">
                      Review fields: {policyConflictNotice.highlightedFields.join(", ")}
                    </div>
                  )}
                </div>
              </div>
            )}

            {fieldDefs.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {fieldDefs.map((field) => {
                  const isHighlighted = policyConflictNotice?.highlightedFields.includes(field.field_id);
                  const val = policyAnswers[field.field_id];
                  const updateField = (nextVal: unknown) => {
                    onChangePolicyAnswers?.({
                      ...policyAnswers,
                      [field.field_id]: nextVal,
                    });
                  };

                  if (field.type === "boolean") {
                    return (
                      <div
                        key={field.field_id}
                        className={`rounded-lg border p-3 flex items-center justify-between gap-3 ${
                          isHighlighted
                            ? "border-amber-400 bg-amber-50/60"
                            : "border-[#E9DDD0] bg-[#FDF8F3]"
                        }`}
                      >
                        <span className="text-xs font-semibold text-[#2B2420]">{field.prompt}</span>
                        <PillToggle
                          ariaLabel={field.prompt}
                          checked={Boolean(val === true || val === "true")}
                          onChange={(next) => updateField(next)}
                        />
                      </div>
                    );
                  }

                  if (field.type === "enum") {
                    const choices = field.constraint
                      .split("|")
                      .map((s) => s.trim())
                      .filter(Boolean);
                    return (
                      <div key={field.field_id}>
                        <label
                          htmlFor={`policy-field-${field.field_id}`}
                          className="block text-xs font-semibold text-[#2B2420] mb-1.5"
                        >
                          {field.prompt} <span className="text-[#C24A18]">*</span>
                        </label>
                        <select
                          id={`policy-field-${field.field_id}`}
                          value={typeof val === "string" ? val : ""}
                          onChange={(e) => updateField(e.target.value)}
                          className={`w-full rounded-lg border px-3 py-2.5 text-sm text-[#15110E] focus:outline-none focus:ring-2 ${
                            isHighlighted
                              ? "border-amber-400 bg-amber-50/50 focus:ring-amber-300"
                              : "border-[#E9DDD0] bg-[#FDF8F3] focus:border-[#C24A18] focus:ring-[#C24A18]/15"
                          }`}
                        >
                          <option value="">Select option...</option>
                          {choices.map((ch) => (
                            <option key={ch} value={ch}>
                              {ch}
                            </option>
                          ))}
                        </select>
                      </div>
                    );
                  }

                  if (field.type === "integer") {
                    const m = field.constraint.match(/^(-?\d+)\.\.(-?\d+)$/);
                    const min = m ? Number(m[1]) : undefined;
                    const max = m ? Number(m[2]) : undefined;
                    return (
                      <div key={field.field_id}>
                        <label
                          htmlFor={`policy-field-${field.field_id}`}
                          className="block text-xs font-semibold text-[#2B2420] mb-1.5"
                        >
                          {field.prompt} <span className="text-[#C24A18]">*</span>
                          {m ? (
                            <span className="ml-1.5 text-[11px] font-normal text-[#6B615A]">
                              ({min}–{max})
                            </span>
                          ) : null}
                        </label>
                        <input
                          id={`policy-field-${field.field_id}`}
                          type="number"
                          min={min}
                          max={max}
                          step={1}
                          value={val === undefined || val === null ? "" : String(val)}
                          onChange={(e) =>
                            updateField(e.target.value === "" ? "" : Number(e.target.value))
                          }
                          className={`w-full rounded-lg border px-3 py-2.5 text-sm text-[#15110E] focus:outline-none focus:ring-2 ${
                            isHighlighted
                              ? "border-amber-400 bg-amber-50/50 focus:ring-amber-300"
                              : "border-[#E9DDD0] bg-[#FDF8F3] focus:border-[#C24A18] focus:ring-[#C24A18]/15"
                          }`}
                        />
                      </div>
                    );
                  }

                  return (
                    <div key={field.field_id}>
                      <label
                        htmlFor={`policy-field-${field.field_id}`}
                        className="block text-xs font-semibold text-[#2B2420] mb-1.5"
                      >
                        {field.prompt} <span className="text-[#C24A18]">*</span>
                      </label>
                      <input
                        id={`policy-field-${field.field_id}`}
                        type="text"
                        value={typeof val === "string" ? val : ""}
                        onChange={(e) => updateField(e.target.value)}
                        className={`w-full rounded-lg border px-3 py-2.5 text-sm text-[#15110E] focus:outline-none focus:ring-2 ${
                          isHighlighted
                            ? "border-amber-400 bg-amber-50/50 focus:ring-amber-300"
                            : "border-[#E9DDD0] bg-[#FDF8F3] focus:border-[#C24A18] focus:ring-[#C24A18]/15"
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        );
      })()}

      {blockingImageIssue && (
        <div
          role="alert"
          className="rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-sm px-4 py-3 flex items-start gap-2.5"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
          <span>{blockingImageIssue}</span>
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="rounded-lg bg-rose-50 border border-rose-200 text-rose-900 text-sm px-4 py-3 flex items-start gap-2.5"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" aria-hidden="true" />
          <span>{submitError}</span>
        </div>
      )}

      {analyzing && (
        <div
          aria-live="polite"
          className="rounded-lg border border-[#E9DDD0] bg-[#FFFDFB] p-5 space-y-3 animate-pulse"
        >
          <div className="flex items-center justify-between">
            <div className="h-4 w-48 rounded bg-[#F7ECDF]" />
            <div className="h-5 w-24 rounded-full bg-[#F7ECDF]" />
          </div>
          <div className="h-3 w-full rounded bg-[#F7ECDF]" />
          <div className="h-3 w-4/5 rounded bg-[#F7ECDF]" />
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <button
          type="submit"
          disabled={analyzing}
          className="w-full sm:w-auto inline-flex items-center justify-center gap-2.5 px-7 py-3.5 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-sm font-semibold shadow-sm hover:-translate-y-0.5 transition-all disabled:opacity-60 cursor-pointer"
        >
          {analyzing ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>{t.analyzingBtn}</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4 text-[#2F6B4F]" aria-hidden="true" />
              <span>{t.analyzeBtn}</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </>
          )}
        </button>

        <span className="text-xs text-[#6B615A]">
          {lang === "mr"
            ? "टप्पा ५ मध्ये अंतिम सबमिशनपूर्वी तुम्ही सर्व माहिती तपासू व बदलू शकता."
            : lang === "hi"
              ? "चरण 5 में अंतिम सबमिशन से पहले आप सभी विवरण देख और बदल सकते हैं।"
              : "Step 5 lets you review & edit everything before final submission."}
        </span>
      </div>
    </form>
  );
}
