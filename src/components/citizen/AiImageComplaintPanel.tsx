"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Building2,
  Camera,
  CheckCircle2,
  Layers,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { formatLocalizedNumber, toLocalizedDigits, type LangCode } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";

export interface AnalyzedDetectionItem {
  detection_id: string;
  image_id: string;
  issue_name: string;
  category_key: string;
  category: string;
  mapped_category_id: string | null;
  mapped_department_id: string;
  mapped_department_name: string;
  department: string;
  description: string;
  severity: "Critical" | "High" | "Medium" | "Low";
  confidence: number;
  recommended_action: string;
  requires_human_review: boolean;
  safety_hazard: boolean;
  linked_task_id?: string | null;
}

export interface AnalyzedImagePayload {
  image: {
    imageId: string;
    originalFilename: string;
    mimeType: string;
    sizeBytes: number;
    width: number;
    height: number;
    blurScore: number;
    isBlurry: boolean;
    qualityStatus: string;
    sha256Hash: string;
    perceptualHash: string;
    analysisStatus: string;
    opencvServiceUsed: boolean;
    latencyMs: number;
    summary: string;
    requiresHumanReview: boolean;
    warnings: string[];
    imageUrl: string;
  };
  duplicate: {
    duplicateDetected: boolean;
    duplicateType: string;
    duplicateOfImageId: string | null;
    duplicateGrievanceId: string | null;
    similarityScore: number;
  };
  detections: AnalyzedDetectionItem[];
  overallRequiresHumanReview: boolean;
  warnings: string[];
  visionError: string | null;
}

interface AiImageComplaintPanelProps {
  isAuthenticated: boolean;
  taluka: string;
  locality: string;
  citizenName: string;
  citizenContact: string;
  complaintHint: string;
  onApplyToComplaintForm?: (payload: {
    generatedText: string;
    primaryCategoryId?: string | null;
    filesToSync?: File[];
  }) => void;
  onSubmittedSuccess?: (receipt: {
    grievanceId: string;
    status: string;
    incidentId: string | null;
    traceId: string | null;
    createdTasks: Array<{
      taskId: string;
      taskCode: string;
      departmentId: string;
      departmentName: string;
      title: string;
      status: string;
    }>;
  }) => void;
}

const AI_VISION_COPY: Record<
  LangCode,
  {
    title: string;
    badge: string;
    subtitle: string;
    dropHint: string;
    dropSub: string;
    unsupported: (name: string) => string;
    sizeLimit: (name: string) => string;
    maxImagesErr: (max: number) => string;
    signInFirst: string;
    uploadOneFirst: string;
    analyzeFailed: (name: string) => string;
    genericAnalyzeErr: string;
    genericSubmitErr: string;
    replaceBtn: string;
    replaceTitle: string;
    removeTitle: string;
    kbUnit: string;
    scanningText: string;
    retryBtn: string;
    reAnalyzeBtn: string;
    scanBtn: (count: number) => string;
    applyToFormBtn: string;
    directSubmitBtn: string;
    resultsHeading: (count: number) => string;
    blurLabel: (score: number, blurry: boolean) => string;
    qualityLabel: (q: string) => string;
    msUnit: string;
    duplicateMsg: (dupType: string, pct: number, imgId: string | null, grvId: string | null) => string;
    visualSummary: string;
    noIssuesMsg: string;
    confidenceLabel: (pct: number) => string;
    actionLabel: string;
    hazardReview: string;
    humanReview: string;
    submittedTitle: (id: string, status: string) => string;
    dispatchedTitle: string;
    severityMap: Record<string, string>;
  }
> = {
  en: {
    title: "AI Vision Multi-Issue Photo Scanner",
    badge: "OpenCV + Gemini Vision",
    subtitle:
      "Upload site photos (JPEG, JPG, PNG, WEBP) to detect multiple infrastructure issues, assess severity & blur quality, and auto-route tasks per department.",
    dropHint: "Drag & drop civic issue photos here, or click to select",
    dropSub: "Supports JPEG, JPG, PNG, WEBP • Up to 8 MB each • Blur & SHA-256 duplicate verified",
    unsupported: (name) => `"${name}" is unsupported. Please upload JPEG, JPG, PNG, or WEBP images.`,
    sizeLimit: (name) => `"${name}" must be under 8 MB.`,
    maxImagesErr: (max) => `Maximum ${max} images allowed per analysis batch.`,
    signInFirst: "Please sign in first to analyze civic issue photos with AI Vision.",
    uploadOneFirst: "Please upload at least one image first.",
    analyzeFailed: (name) => `Failed to analyze "${name}".`,
    genericAnalyzeErr: "Image analysis failed. Please retry.",
    genericSubmitErr: "Failed to submit detected complaint.",
    replaceBtn: "Replace",
    replaceTitle: "Replace image",
    removeTitle: "Remove image",
    kbUnit: "KB",
    scanningText: "Running OpenCV quality validation & Gemini Vision multi-issue scan...",
    retryBtn: "Retry",
    reAnalyzeBtn: "Re-Analyze Images",
    scanBtn: (count) => `Scan ${count} Image(s) with AI`,
    applyToFormBtn: "Fill Complaint Description from AI",
    directSubmitBtn: "Submit & Auto-Create Department Tasks",
    resultsHeading: (count) => `AI Detection Results (${count} issue${count === 1 ? "" : "s"} identified)`,
    blurLabel: (score, blurry) => `OpenCV Blur Score: ${score} (${blurry ? "Blurry" : "Sharp"})`,
    qualityLabel: (q) => `Quality: ${q}`,
    msUnit: "ms",
    duplicateMsg: (dupType, pct, imgId, grvId) =>
      `Duplicate/similar photo detected (${dupType}, ${pct}% match with ${imgId ?? ""}${grvId ? ` on ${grvId}` : ""}).`,
    visualSummary: "Visual Summary:",
    noIssuesMsg:
      "No specific civic infrastructure failure was isolated with high confidence. Submitting will route this image for human officer inspection.",
    confidenceLabel: (pct) => `Confidence: ${pct}%`,
    actionLabel: "Action:",
    hazardReview: "Safety Hazard — Urgent Human Officer Review Flagged",
    humanReview: "Flagged for Human Officer Review",
    submittedTitle: (id, status) => `Complaint ${id} Submitted (${status})`,
    dispatchedTitle: "Multi-Department Tasks Automatically Dispatched:",
    severityMap: { Critical: "Critical", High: "High", Medium: "Medium", Low: "Low" },
  },
  hi: {
    title: "AI विज़न मल्टी-इश्यू फ़ोटो स्कैनर",
    badge: "OpenCV + Gemini Vision",
    subtitle:
      "एक साथ कई बुनियादी समस्याओं की पहचान, गंभीरता व ब्लर गुणवत्ता जांच और विभाग-वार कार्य निर्माण हेतु स्थल फ़ोटो (JPEG, JPG, PNG, WEBP) अपलोड करें।",
    dropHint: "समस्या के फ़ोटो यहाँ खींचकर छोड़ें या चुनने के लिए क्लिक करें",
    dropSub: "JPEG, JPG, PNG, WEBP समर्थित • अधिकतम 8 MB प्रति फ़ोटो • ब्लर व SHA-256 डुप्लिकेट जांच",
    unsupported: (name) => `"${name}" समर्थित नहीं है। कृपया JPEG, JPG, PNG या WEBP फ़ोटो अपलोड करें।`,
    sizeLimit: (name) => `"${name}" का आकार 8 MB से कम होना चाहिए।`,
    maxImagesErr: (max) => `एक बार में अधिकतम ${max} फ़ोटो की अनुमति है।`,
    signInFirst: "AI विज़न से फ़ोटो विश्लेषण के लिए कृपया पहले साइन इन करें।",
    uploadOneFirst: "कृपया पहले कम से कम एक फ़ोटो अपलोड करें।",
    analyzeFailed: (name) => `"${name}" का विश्लेषण विफल रहा।`,
    genericAnalyzeErr: "फ़ोटो विश्लेषण विफल। कृपया पुनः प्रयास करें।",
    genericSubmitErr: "फ़ोटो आधारित शिकायत दर्ज करने में त्रुटि हुई।",
    replaceBtn: "बदलें",
    replaceTitle: "फ़ोटो बदलें",
    removeTitle: "फ़ोटो हटाएँ",
    kbUnit: "KB",
    scanningText: "OpenCV गुणवत्ता जांच और Gemini Vision बहु-समस्या स्कैन चल रहा है...",
    retryBtn: "पुनः प्रयास करें",
    reAnalyzeBtn: "फ़ोटो पुनः स्कैन करें",
    scanBtn: (count) => `AI से ${count} फ़ोटो स्कैन करें`,
    applyToFormBtn: "AI परिणाम से शिकायत विवरण भरें",
    directSubmitBtn: "सबमिट करें और विभागीय कार्य बनाएँ",
    resultsHeading: (count) => `AI पहचान परिणाम (${count} समस्याएँ मिलीं)`,
    blurLabel: (score, blurry) => `OpenCV ब्लर स्कोर: ${score} (${blurry ? "धुंधला" : "स्पष्ट"})`,
    qualityLabel: (q) => `गुणवत्ता: ${q}`,
    msUnit: "ms",
    duplicateMsg: (dupType, pct, imgId, grvId) =>
      `डुप्लिकेट/समान फ़ोटो मिला (${dupType}, ${pct}% मिलान ${imgId ?? ""}${grvId ? `, केस ${grvId}` : ""})।`,
    visualSummary: "दृश्य सारांश:",
    noIssuesMsg:
      "उच्च विश्वास के साथ कोई विशिष्ट बुनियादी खराबी अलग नहीं हो सकी। सबमिट करने पर यह फ़ोटो मानव अधिकारी जांच के लिए भेजा जाएगा।",
    confidenceLabel: (pct) => `विश्वास स्तर: ${pct}%`,
    actionLabel: "सुझावित कार्रवाई:",
    hazardReview: "सुरक्षा जोखिम — तत्काल मानव अधिकारी समीक्षा आवश्यक",
    humanReview: "मानव अधिकारी समीक्षा हेतु चिह्नित",
    submittedTitle: (id, status) => `शिकायत ${id} दर्ज हुई (${status})`,
    dispatchedTitle: "बहु-विभागीय कार्य स्वतः आवंटित किए गए:",
    severityMap: { Critical: "अतिगंभीर", High: "उच्च", Medium: "मध्यम", Low: "कम" },
  },
  mr: {
    title: "एआय (AI) व्हिजन बहु-समस्या फोटो स्कॅनर",
    badge: "OpenCV + Gemini Vision",
    subtitle:
      "एकाच फोटोतील अनेक नागरी समस्या शोधण्यासाठी, तीव्रता व अस्पष्टता (blur) तपासण्यासाठी आणि विभागनिहाय कामे स्वयंचलित पाठवण्यासाठी फोटो (JPEG, JPG, PNG, WEBP) अपलोड करा.",
    dropHint: "समस्येचे फोटो येथे ड्रॅग करून सोडा किंवा निवडण्यासाठी क्लिक करा",
    dropSub: "JPEG, JPG, PNG, WEBP समर्थित • प्रत्येक फोटो कमाल ८ MB • अस्पष्टता व SHA-२५६ डुप्लिकेट तपासणी",
    unsupported: (name) => `"${name}" स्वरूप समर्थित नाही. कृपया JPEG, JPG, PNG किंवा WEBP फोटो अपलोड करा.`,
    sizeLimit: (name) => `"${name}" चा आकार ८ MB पेक्षा कमी असणे आवश्यक आहे.`,
    maxImagesErr: (max) => `एकाच वेळी कमाल ${formatLocalizedNumber(max, "mr")} फोटो तपासता येतात.`,
    signInFirst: "एआय व्हिजनद्वारे फोटो तपासण्यासाठी कृपया आधी साइन इन करा.",
    uploadOneFirst: "कृपया आधी किमान एक फोटो अपलोड करा.",
    analyzeFailed: (name) => `"${name}" चे विश्लेषण अयशस्वी झाले.`,
    genericAnalyzeErr: "फोटो विश्लेषण अयशस्वी. कृपया पुन्हा प्रयत्न करा.",
    genericSubmitErr: "फोटो-आधारित तक्रार नोंदवता आली नाही.",
    replaceBtn: "बदला",
    replaceTitle: "फोटो बदला",
    removeTitle: "फोटो काढा",
    kbUnit: "KB",
    scanningText: "OpenCV गुणवत्ता तपासणी व Gemini Vision बहु-समस्या स्कॅन सुरू आहे...",
    retryBtn: "पुन्हा प्रयत्न करा",
    reAnalyzeBtn: "फोटो पुन्हा स्कॅन करा",
    scanBtn: (count) => `AI ने ${formatLocalizedNumber(count, "mr")} फोटो स्कॅन करा`,
    applyToFormBtn: "AI वर्णनावरून तक्रार मजकूर भरा",
    directSubmitBtn: "सबमिट करा आणि विभागीय कामे तयार करा",
    resultsHeading: (count) => `AI शोध परिणाम (${formatLocalizedNumber(count, "mr")} समस्या आढळल्या)`,
    blurLabel: (score, blurry) =>
      `OpenCV अस्पष्टता गुण: ${toLocalizedDigits(score, "mr")} (${blurry ? "अस्पष्ट" : "स्पष्ट"})`,
    qualityLabel: (q) => `गुणवत्ता: ${q}`,
    msUnit: "मिलीसेकंद",
    duplicateMsg: (dupType, pct, imgId, grvId) =>
      `डुप्लिकेट/सारखा फोटो आढळला (${dupType}, ${toLocalizedDigits(pct, "mr")}% जुळणी: ${imgId ?? ""}${grvId ? `, तक्रार ${grvId}` : ""}).`,
    visualSummary: "दृश्य सारांश:",
    noIssuesMsg:
      "उच्च खात्रीसह विशिष्ट पायाभूत सुविधा बिघाड वेगळा ओळखला गेला नाही. सबमिट केल्यास हा फोटो मानवी अधिकारी तपासणीसाठी पाठवला जाईल.",
    confidenceLabel: (pct) => `खात्री: ${toLocalizedDigits(pct, "mr")}%`,
    actionLabel: "सुचवलेली कारवाई:",
    hazardReview: "सुरक्षा धोका — तातडीच्या मानवी अधिकारी पुनरावलोकनासाठी चिन्हांकित",
    humanReview: "मानवी अधिकारी तपासणीसाठी चिन्हांकित",
    submittedTitle: (id, status) => `तक्रार ${id} नोंदवली (${status})`,
    dispatchedTitle: "स्वयंचलितपणे तयार केलेली बहु-विभागीय कामे:",
    severityMap: { Critical: "अतिगंभीर", High: "उच्च", Medium: "मध्यम", Low: "कमी" },
  },
};

const ACCEPTED_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const ACCEPTED_EXT = /\.(jpe?g|jfif|png|webp)$/i;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const MAX_IMAGES = 5;

function severityBadgeClass(sev: string): string {
  switch (sev) {
    case "Critical":
      return "bg-rose-100 text-rose-800 border-rose-300";
    case "High":
      return "bg-orange-100 text-orange-800 border-orange-300";
    case "Medium":
      return "bg-amber-100 text-amber-800 border-amber-300";
    default:
      return "bg-emerald-100 text-emerald-800 border-emerald-300";
  }
}

export function AiImageComplaintPanel({
  isAuthenticated,
  taluka,
  locality,
  citizenName,
  citizenContact,
  complaintHint,
  onApplyToComplaintForm,
  onSubmittedSuccess,
}: AiImageComplaintPanelProps) {
  const [lang] = usePortalLang();
  const vt = AI_VISION_COPY[lang];
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [results, setResults] = useState<AnalyzedImagePayload[]>([]);
  const [replaceIndex, setReplaceIndex] = useState<number | null>(null);
  const [submittedConfirmation, setSubmittedConfirmation] = useState<{
    grievanceId: string;
    status: string;
    createdTasks: Array<{
      taskId: string;
      taskCode: string;
      departmentId: string;
      departmentName: string;
      title: string;
      status: string;
    }>;
  } | null>(null);

  const inputRef = useRef<HTMLInputElement | null>(null);

  const previews = useMemo(
    () => selectedFiles.map((f) => URL.createObjectURL(f)),
    [selectedFiles]
  );

  useEffect(() => {
    return () => {
      previews.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [previews]);

  function validateAndAddFiles(fileList: FileList | File[]) {
    setErrorMsg(null);
    setSubmittedConfirmation(null);
    const incoming = Array.from(fileList);
    if (incoming.length === 0) return;

    const next = [...selectedFiles];
    for (const file of incoming) {
      const typeOk = ACCEPTED_TYPES.has(file.type.toLowerCase()) || ACCEPTED_EXT.test(file.name);
      if (!typeOk) {
        setErrorMsg(vt.unsupported(file.name));
        continue;
      }
      if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
        setErrorMsg(vt.sizeLimit(file.name));
        continue;
      }

      if (replaceIndex !== null && replaceIndex >= 0 && replaceIndex < next.length) {
        next[replaceIndex] = file;
        setReplaceIndex(null);
        setResults((prev) => prev.filter((_, idx) => idx !== replaceIndex));
        break;
      }

      if (next.length >= MAX_IMAGES) {
        setErrorMsg(vt.maxImagesErr(MAX_IMAGES));
        break;
      }
      const dup = next.some((existing) => existing.name === file.name && existing.size === file.size);
      if (!dup) next.push(file);
    }
    setSelectedFiles(next);
  }

  function handleRemoveImage(idx: number) {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== idx));
    setResults((prev) => prev.filter((_, i) => i !== idx));
    setErrorMsg(null);
  }

  async function handleAnalyzeAll() {
    if (!isAuthenticated) {
      setErrorMsg(vt.signInFirst);
      return;
    }
    if (selectedFiles.length === 0) {
      setErrorMsg(vt.uploadOneFirst);
      return;
    }
    setAnalyzing(true);
    setErrorMsg(null);
    setUploadProgress(15);

    const collected: AnalyzedImagePayload[] = [];
    try {
      for (let i = 0; i < selectedFiles.length; i += 1) {
        const file = selectedFiles[i];
        setUploadProgress(Math.round(((i + 0.35) / selectedFiles.length) * 85));
        const form = new FormData();
        form.append("file", file);
        if (complaintHint.trim()) {
          form.append("hint", complaintHint.trim());
        }

        const res = await fetch("/api/complaints/image/analyze", {
          method: "POST",
          body: form,
        });
        const rawText = await res.text();
        let data: Record<string, unknown> = {};
        if (rawText) {
          try {
            data = JSON.parse(rawText) as Record<string, unknown>;
          } catch {
            throw new Error(`Server returned invalid response (HTTP ${res.status}). Please retry.`);
          }
        }
        if (!res.ok || !data.ok) {
          throw new Error((typeof data.error === "string" && data.error) || vt.analyzeFailed(file.name));
        }
        collected.push(data as unknown as AnalyzedImagePayload);
        setUploadProgress(Math.round(((i + 1) / selectedFiles.length) * 100));
      }
      setResults(collected);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : vt.genericAnalyzeErr);
    } finally {
      setAnalyzing(false);
    }
  }

  const allDetections = useMemo(
    () => results.flatMap((r) => r.detections),
    [results]
  );

  function handleApplyToForm() {
    if (!onApplyToComplaintForm || allDetections.length === 0) return;
    const summaryLines = allDetections.map(
      (d, idx) =>
        `${idx + 1}. ${d.issue_name} (${d.mapped_department_name}, Severity: ${d.severity}): ${d.description}`
    );
    const firstCat = allDetections.find((d) => d.mapped_category_id)?.mapped_category_id ?? null;
    onApplyToComplaintForm({
      generatedText: `AI-Detected Civic Issues from Uploaded Photos:\n${summaryLines.join("\n")}`,
      primaryCategoryId: firstCat,
      filesToSync: selectedFiles,
    });
  }

  async function handleDirectSubmit() {
    if (!isAuthenticated || results.length === 0) return;
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/complaints/image/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageIds: results.map((r) => r.image.imageId),
          complaintText: complaintHint.trim(),
          taluka: taluka || "Nanded",
          locality: locality.trim(),
          citizenName: citizenName.trim() || undefined,
          citizenContact: citizenContact.trim() || undefined,
          confirmed: true,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        throw new Error(data.error || "Unable to submit image-detected complaint.");
      }
      setSubmittedConfirmation({
        grievanceId: data.grievanceId,
        status: data.status,
        createdTasks: Array.isArray(data.createdTasks) ? data.createdTasks : [],
      });
      if (onSubmittedSuccess) {
        onSubmittedSuccess({
          grievanceId: data.grievanceId,
          status: data.status,
          incidentId: data.incidentId ?? null,
          traceId: data.traceId ?? null,
          createdTasks: Array.isArray(data.createdTasks) ? data.createdTasks : [],
        });
      }
      setSelectedFiles([]);
      setResults([]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : vt.genericSubmitErr);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="bg-[#FFFDFB] rounded-lg border border-[#E9DDD0] p-5 sm:p-6 shadow-2xs space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#FCEEE5] border border-[#E8D7C3] flex items-center justify-center text-[#C24A18] shrink-0">
            <Camera className="w-4.5 h-4.5" aria-hidden="true" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-serif text-base font-bold text-[#15110E]">
                {vt.title}
              </h3>
              <span className="px-2 py-0.5 rounded bg-[#FCEEE5] border border-[#E8D7C3] text-[10px] font-bold text-[#C24A18] uppercase tracking-wide">
                {vt.badge}
              </span>
            </div>
            <p className="text-xs text-[#6B615A] mt-0.5">
              {vt.subtitle}
            </p>
          </div>
        </div>
      </div>

      {/* Drag and drop zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          validateAndAddFiles(e.dataTransfer.files);
        }}
        onClick={() => {
          setReplaceIndex(null);
          inputRef.current?.click();
        }}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setReplaceIndex(null);
            inputRef.current?.click();
          }
        }}
        className={`rounded-lg border-2 border-dashed p-5 text-center transition-all cursor-pointer ${
          dragActive
            ? "border-[#C24A18] bg-[#FCEEE5]/70"
            : "border-[#DECBB8] bg-[#FDF8F3] hover:border-[#C24A18] hover:bg-[#FCEEE5]/35"
        }`}
      >
        <Upload className="w-5 h-5 text-[#C24A18] mx-auto mb-2" aria-hidden="true" />
        <p className="text-xs sm:text-sm font-semibold text-[#15110E]">
          {vt.dropHint}
        </p>
        <p className="text-[11px] text-[#6B615A] mt-1">
          {vt.dropSub}
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".jpg,.jpeg,.jfif,.png,.webp,image/jpeg,image/jpg,image/png,image/webp"
          className="sr-only"
          onChange={(e) => {
            if (e.target.files) validateAndAddFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {/* Selected previews */}
      {selectedFiles.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {selectedFiles.map((file, idx) => (
            <div
              key={`${file.name}-${file.size}-${idx}`}
              className="rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] overflow-hidden flex flex-col"
            >
              <div className="relative h-32 bg-[#EFE5DA]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={previews[idx]}
                  alt={file.name}
                  className="w-full h-full object-cover"
                />
                <div className="absolute top-2 right-2 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setReplaceIndex(idx);
                      inputRef.current?.click();
                    }}
                    title={vt.replaceTitle}
                    className="px-2 py-1 rounded bg-white/95 text-[10px] font-semibold text-[#15110E] border border-[#E9DDD0] hover:border-[#C24A18] cursor-pointer flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    {vt.replaceBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveImage(idx)}
                    title={vt.removeTitle}
                    className="p-1 rounded bg-white/95 text-rose-700 border border-[#E9DDD0] hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="p-2.5 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#15110E] truncate">{file.name}</span>
                <span className="text-[11px] text-[#6B615A] shrink-0">
                  {toLocalizedDigits((file.size / 1024).toFixed(0), lang)} {vt.kbUnit}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Progress / Actions */}
      {analyzing && (
        <div className="rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] p-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold text-[#C24A18]">
            <span className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              {vt.scanningText}
            </span>
            <span>{toLocalizedDigits(uploadProgress, lang)}%</span>
          </div>
          <div className="h-2 rounded-full bg-[#EFE5DA] overflow-hidden">
            <div
              className="h-full bg-[#C24A18] transition-all duration-300"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-900 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          {selectedFiles.length > 0 && !analyzing && (
            <button
              type="button"
              onClick={handleAnalyzeAll}
              className="px-2.5 py-1 rounded bg-rose-700 text-white text-[11px] font-semibold hover:bg-rose-800 cursor-pointer shrink-0"
            >
              {vt.retryBtn}
            </button>
          )}
        </div>
      )}

      {selectedFiles.length > 0 && (
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={analyzing || submitting}
            onClick={handleAnalyzeAll}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#C24A18] text-white text-xs font-semibold hover:bg-[#A63D12] disabled:opacity-50 cursor-pointer"
          >
            {analyzing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {results.length > 0 ? vt.reAnalyzeBtn : vt.scanBtn(selectedFiles.length)}
          </button>

          {allDetections.length > 0 && onApplyToComplaintForm && (
            <button
              type="button"
              onClick={handleApplyToForm}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#C24A18] bg-[#FCEEE5] text-[#C24A18] text-xs font-semibold hover:bg-[#F7DFD0] cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              {vt.applyToFormBtn}
            </button>
          )}

          {results.length > 0 && (
            <button
              type="button"
              disabled={submitting}
              onClick={handleDirectSubmit}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2F6B4F] text-white text-xs font-semibold hover:bg-[#24553E] disabled:opacity-50 cursor-pointer"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Layers className="w-4 h-4" />}
              {vt.directSubmitBtn}
            </button>
          )}
        </div>
      )}

      {/* Analysis Result Panel */}
      {results.length > 0 && (
        <div className="space-y-4 pt-2 border-t border-[#EFE5DA]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#6B615A]">
              {vt.resultsHeading(allDetections.length)}
            </h4>
          </div>

          {results.map((res) => (
            <div
              key={res.image.imageId}
              className="rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono font-bold text-[#15110E]">{res.image.imageId}</span>
                  <span className="text-[#6B615A]">{res.image.originalFilename}</span>
                  <span className="px-2 py-0.5 rounded bg-white border border-[#E9DDD0] text-[11px] text-[#4A423B]">
                    {toLocalizedDigits(res.image.width, lang)}×{toLocalizedDigits(res.image.height, lang)}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                      res.image.isBlurry
                        ? "bg-amber-100 border-amber-300 text-amber-900"
                        : "bg-emerald-50 border-emerald-200 text-emerald-800"
                    }`}
                  >
                    {res.image.opencvServiceUsed
                      ? vt.blurLabel(res.image.blurScore, res.image.isBlurry)
                      : vt.qualityLabel(res.image.qualityStatus)}
                  </span>
                </div>
                <span className="text-[11px] text-[#6B615A]">
                  {toLocalizedDigits(res.image.latencyMs, lang)} {vt.msUnit}
                </span>
              </div>

              {res.duplicate.duplicateDetected && (
                <div className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    {vt.duplicateMsg(
                      res.duplicate.duplicateType,
                      Math.round(res.duplicate.similarityScore * 100),
                      res.duplicate.duplicateOfImageId,
                      res.duplicate.duplicateGrievanceId
                    )}
                  </span>
                </div>
              )}

              {res.warnings.length > 0 && (
                <div className="text-[11px] text-amber-800 space-y-0.5">
                  {res.warnings.map((w, i) => (
                    <div key={i} className="flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{w}</span>
                    </div>
                  ))}
                </div>
              )}

              {res.image.summary && (
                <p className="text-xs text-[#2B2420] bg-white rounded-md border border-[#EFE5DA] px-3 py-2">
                  <strong>{vt.visualSummary}</strong> {res.image.summary}
                </p>
              )}

              {res.detections.length === 0 ? (
                <div className="rounded-md border border-slate-200 bg-white p-3 text-xs text-[#4A423B]">
                  {vt.noIssuesMsg}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {res.detections.map((det) => (
                    <div
                      key={det.detection_id}
                      className="rounded-lg border border-[#E9DDD0] bg-white p-3.5 space-y-2 shadow-2xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-sm font-bold text-[#15110E]">{det.issue_name}</div>
                          <div className="text-[11px] text-[#6B615A]">{det.category}</div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded border text-[11px] font-bold shrink-0 ${severityBadgeClass(det.severity)}`}
                        >
                          {vt.severityMap[det.severity] ?? det.severity}
                        </span>
                      </div>

                      <p className="text-xs text-[#2B2420]">{det.description}</p>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FDF8F3] border border-[#E9DDD0] font-semibold text-[#15110E]">
                          <Building2 className="w-3 h-3 text-[#C24A18]" />
                          {det.mapped_department_name} ({det.mapped_department_id})
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                          {vt.confidenceLabel(Math.round(det.confidence * 100))}
                        </span>
                      </div>

                      <div className="text-[11px] text-[#4A423B]">
                        <strong>{vt.actionLabel}</strong> {det.recommended_action}
                      </div>

                      {det.requires_human_review && (
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded px-2 py-1">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {det.safety_hazard ? vt.hazardReview : vt.humanReview}
                          </span>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {submittedConfirmation && (
        <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-4 space-y-2 text-xs text-emerald-950">
          <div className="flex items-center gap-2 font-bold text-sm">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            <span>
              {vt.submittedTitle(submittedConfirmation.grievanceId, submittedConfirmation.status)}
            </span>
          </div>
          {submittedConfirmation.createdTasks.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="font-semibold">{vt.dispatchedTitle}</div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {submittedConfirmation.createdTasks.map((t) => (
                  <div
                    key={t.taskId}
                    className="rounded border border-emerald-200 bg-white px-2.5 py-2 flex items-center justify-between gap-2"
                  >
                    <div>
                      <div className="font-semibold text-[#15110E]">
                        {t.taskCode}: {t.title}
                      </div>
                      <div className="text-[11px] text-[#6B615A]">
                        {t.departmentName} ({t.departmentId})
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                      {t.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
