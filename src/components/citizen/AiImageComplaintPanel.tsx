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

const ACCEPTED_TYPES = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
const ACCEPTED_EXT = /\.(jpe?g|png|webp)$/i;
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
        setErrorMsg(`"${file.name}" is unsupported. Please upload JPEG, JPG, PNG, or WEBP images.`);
        continue;
      }
      if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
        setErrorMsg(`"${file.name}" must be under 8 MB.`);
        continue;
      }

      if (replaceIndex !== null && replaceIndex >= 0 && replaceIndex < next.length) {
        next[replaceIndex] = file;
        setReplaceIndex(null);
        setResults((prev) => prev.filter((_, idx) => idx !== replaceIndex));
        break;
      }

      if (next.length >= MAX_IMAGES) {
        setErrorMsg(`Maximum ${MAX_IMAGES} images allowed per analysis batch.`);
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
      setErrorMsg("Please sign in first to analyze civic issue photos with AI Vision.");
      return;
    }
    if (selectedFiles.length === 0) {
      setErrorMsg("Please upload at least one image first.");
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
        const data = await res.json();
        if (!res.ok || !data.ok) {
          throw new Error(data.error || `Failed to analyze "${file.name}".`);
        }
        collected.push(data as AnalyzedImagePayload);
        setUploadProgress(Math.round(((i + 1) / selectedFiles.length) * 100));
      }
      setResults(collected);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Image analysis failed. Please retry.");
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
      setErrorMsg(err instanceof Error ? err.message : "Failed to submit detected complaint.");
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
                AI Vision Multi-Issue Photo Scanner
              </h3>
              <span className="px-2 py-0.5 rounded bg-[#FCEEE5] border border-[#E8D7C3] text-[10px] font-bold text-[#C24A18] uppercase tracking-wide">
                OpenCV + Gemini Vision
              </span>
            </div>
            <p className="text-xs text-[#6B615A] mt-0.5">
              Upload site photos (JPEG, JPG, PNG, WEBP) to detect multiple infrastructure issues, assess severity &amp; blur quality, and auto-route tasks per department.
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
          Drag &amp; drop civic issue photos here, or click to select
        </p>
        <p className="text-[11px] text-[#6B615A] mt-1">
          Supports JPEG, JPG, PNG, WEBP • Up to 8 MB each • Blur &amp; SHA-256 duplicate verified
        </p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/jpg,image/png,image/webp"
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
                    title="Replace image"
                    className="px-2 py-1 rounded bg-white/95 text-[10px] font-semibold text-[#15110E] border border-[#E9DDD0] hover:border-[#C24A18] cursor-pointer flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRemoveImage(idx)}
                    title="Remove image"
                    className="p-1 rounded bg-white/95 text-rose-700 border border-[#E9DDD0] hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
              <div className="p-2.5 flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[#15110E] truncate">{file.name}</span>
                <span className="text-[11px] text-[#6B615A] shrink-0">
                  {(file.size / 1024).toFixed(0)} KB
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
              Running OpenCV quality validation &amp; Gemini Vision multi-issue scan...
            </span>
            <span>{uploadProgress}%</span>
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
              Retry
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
            {results.length > 0 ? "Re-Analyze Images" : `Scan ${selectedFiles.length} Image(s) with AI`}
          </button>

          {allDetections.length > 0 && onApplyToComplaintForm && (
            <button
              type="button"
              onClick={handleApplyToForm}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-[#C24A18] bg-[#FCEEE5] text-[#C24A18] text-xs font-semibold hover:bg-[#F7DFD0] cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              Fill Complaint Description from AI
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
              Submit &amp; Auto-Create Department Tasks
            </button>
          )}
        </div>
      )}

      {/* Analysis Result Panel */}
      {results.length > 0 && (
        <div className="space-y-4 pt-2 border-t border-[#EFE5DA]">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-bold uppercase tracking-wider text-[#6B615A]">
              AI Detection Results ({allDetections.length} issue{allDetections.length === 1 ? "" : "s"} identified)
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
                    {res.image.width}×{res.image.height}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded border text-[11px] font-semibold ${
                      res.image.isBlurry
                        ? "bg-amber-100 border-amber-300 text-amber-900"
                        : "bg-emerald-50 border-emerald-200 text-emerald-800"
                    }`}
                  >
                    {res.image.opencvServiceUsed
                      ? `OpenCV Blur Score: ${res.image.blurScore} (${res.image.isBlurry ? "Blurry" : "Sharp"})`
                      : `Quality: ${res.image.qualityStatus}`}
                  </span>
                </div>
                <span className="text-[11px] text-[#6B615A]">{res.image.latencyMs} ms</span>
              </div>

              {res.duplicate.duplicateDetected && (
                <div className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>
                    Duplicate/similar photo detected ({res.duplicate.duplicateType},{" "}
                    {Math.round(res.duplicate.similarityScore * 100)}% match with{" "}
                    {res.duplicate.duplicateOfImageId}
                    {res.duplicate.duplicateGrievanceId ? ` on ${res.duplicate.duplicateGrievanceId}` : ""}).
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
                  <strong>Visual Summary:</strong> {res.image.summary}
                </p>
              )}

              {res.detections.length === 0 ? (
                <div className="rounded-md border border-slate-200 bg-white p-3 text-xs text-[#4A423B]">
                  No specific civic infrastructure failure was isolated with high confidence. Submitting will route this image for human officer inspection.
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
                          {det.severity}
                        </span>
                      </div>

                      <p className="text-xs text-[#2B2420]">{det.description}</p>

                      <div className="flex flex-wrap items-center gap-2 text-[11px]">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FDF8F3] border border-[#E9DDD0] font-semibold text-[#15110E]">
                          <Building2 className="w-3 h-3 text-[#C24A18]" />
                          {det.mapped_department_name} ({det.mapped_department_id})
                        </span>
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 font-medium">
                          Confidence: {Math.round(det.confidence * 100)}%
                        </span>
                      </div>

                      <div className="text-[11px] text-[#4A423B]">
                        <strong>Action:</strong> {det.recommended_action}
                      </div>

                      {det.requires_human_review && (
                        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 rounded px-2 py-1">
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {det.safety_hazard
                              ? "Safety Hazard — Urgent Human Officer Review Flagged"
                              : "Flagged for Human Officer Review"}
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
              Complaint {submittedConfirmation.grievanceId} Submitted ({submittedConfirmation.status})
            </span>
          </div>
          {submittedConfirmation.createdTasks.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="font-semibold">Multi-Department Tasks Automatically Dispatched:</div>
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
