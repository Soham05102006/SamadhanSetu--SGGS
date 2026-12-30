"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Loader2, Sparkles } from "lucide-react";

export interface AiDetectionBox {
  class_id: number;
  class_name: string;
  display_name: string;
  confidence: number;
  bounding_box: { x: number; y: number; width: number; height: number };
  bbox_norm: { x1: number; y1: number; x2: number; y2: number };
  category_id: string | null;
  department_id: string | null;
}

export interface AiDetectResponse {
  success: boolean;
  ai_status?: string;
  model_version?: string;
  detection_timestamp?: string;
  image_size?: { width: number; height: number };
  detections: AiDetectionBox[];
  suggested_category: string | null;
  suggested_category_id?: string | null;
  suggested_department: string | null;
  suggested_department_id?: string | null;
  top_confidence?: number | null;
  error?: string;
  message?: string;
}

interface AiImageDetectionCardProps {
  imageFile: File;
  imagePreviewUrl: string;
  currentCategoryId: string;
  onApplyCategory: (categoryId: string) => void;
}

export function AiImageDetectionCard({
  imageFile,
  imagePreviewUrl,
  currentCategoryId,
  onApplyCategory,
}: AiImageDetectionCardProps) {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AiDetectResponse | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function detect() {
      setLoading(true);
      setResult(null);
      try {
        const form = new FormData();
        form.set("image", imageFile, imageFile.name);
        const res = await fetch("/api/ai/detect", { method: "POST", body: form });
        const data = (await res.json()) as AiDetectResponse;
        if (!cancelled) setResult(data);
      } catch {
        if (!cancelled) {
          setResult({
            success: false,
            ai_status: "offline",
            detections: [],
            suggested_category: null,
            suggested_department: null,
            error: "Could not reach AI detection service. You can still submit manually.",
          });
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    detect();
    return () => {
      cancelled = true;
    };
  }, [imageFile]);

  const applied =
    Boolean(result?.suggested_category_id) &&
    currentCategoryId === result?.suggested_category_id;

  return (
    <div className="rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#C24A18]" aria-hidden="true" />
          <span className="text-xs font-bold text-[#15110E]">
            AI Image Inspection (Assistive)
          </span>
        </div>
        {result?.model_version && (
          <span className="text-[10px] font-mono text-[#6B615A] bg-[#FFFDFB] border border-[#E9DDD0] rounded px-1.5 py-0.5">
            {result.model_version}
          </span>
        )}
      </div>

      {loading && (
        <div className="flex items-center gap-2 text-xs text-[#6B615A] py-2">
          <Loader2 className="w-4 h-4 animate-spin text-[#C24A18]" aria-hidden="true" />
          <span>Analyzing uploaded photo with trained YOLO model…</span>
        </div>
      )}

      {!loading && result && !result.success && (
        <div className="flex items-start gap-2 text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
          <span>
            {result.error ||
              result.message ||
              "AI detection unavailable right now. You can still submit your complaint normally."}
          </span>
        </div>
      )}

      {!loading && result && result.success && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
          {/* Annotated Image Preview */}
          <div className="relative w-full overflow-hidden rounded-md border border-[#E9DDD0] bg-[#15110E]">
            <img
              src={imagePreviewUrl}
              alt={`AI preview of ${imageFile.name}`}
              className="block w-full h-auto max-h-64 object-contain"
            />
            {result.detections.map((det, idx) => {
              const left = det.bbox_norm.x1 * 100;
              const top = det.bbox_norm.y1 * 100;
              const width = Math.max(0, (det.bbox_norm.x2 - det.bbox_norm.x1) * 100);
              const height = Math.max(0, (det.bbox_norm.y2 - det.bbox_norm.y1) * 100);
              const pct = Math.round(det.confidence * 100);
              return (
                <div
                  key={`${det.class_name}-${idx}`}
                  style={{
                    left: `${left}%`,
                    top: `${top}%`,
                    width: `${width}%`,
                    height: `${height}%`,
                  }}
                  className="absolute border-2 border-[#FF6B35] bg-[#FF6B35]/15 pointer-events-none"
                >
                  <span className="absolute -top-5 left-0 whitespace-nowrap rounded bg-[#C24A18] px-1.5 py-0.5 text-[10px] font-bold text-white shadow">
                    {det.display_name} {pct}%
                  </span>
                </div>
              );
            })}
          </div>

          {/* Detection Summary & Suggestion */}
          <div className="space-y-2.5 text-xs">
            {result.detections.length === 0 ? (
              <div className="rounded-md bg-[#FFFDFB] border border-[#E9DDD0] p-3 text-[#6B615A]">
                No supported civic defect detected automatically. You can still select the
                category manually and submit your complaint.
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <div className="font-semibold text-[#2B2420]">Detected issues:</div>
                  <div className="flex flex-wrap gap-1.5">
                    {result.detections.slice(0, 6).map((det, idx) => (
                      <span
                        key={`${det.class_name}-tag-${idx}`}
                        className="inline-flex items-center gap-1 rounded-full bg-[#FCEEE5] border border-[#E8B8A2] px-2.5 py-0.5 text-[11px] font-semibold text-[#8A310E]"
                      >
                        {det.display_name} · {Math.round(det.confidence * 100)}%
                      </span>
                    ))}
                  </div>
                </div>

                {result.suggested_category && (
                  <div className="rounded-md bg-[#FFFDFB] border border-[#E9DDD0] p-3 space-y-2">
                    <div className="text-[#6B615A]">Suggested routing:</div>
                    <div className="font-semibold text-[#15110E]">
                      {result.suggested_category}
                    </div>
                    {result.suggested_department && (
                      <div className="text-[11px] text-[#2F6B4F] font-medium">
                        Department: {result.suggested_department}
                      </div>
                    )}
                    {result.suggested_category_id && (
                      <button
                        type="button"
                        onClick={() => onApplyCategory(result.suggested_category_id!)}
                        className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                          applied
                            ? "bg-[#E8F3EC] text-[#2F6B4F] border border-[#B8D8C5]"
                            : "bg-[#C24A18] hover:bg-[#A63D12] text-white"
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        {applied ? "Suggested category applied" : "Use suggested category"}
                      </button>
                    )}
                  </div>
                )}
              </>
            )}

            <p className="text-[10px] text-[#6B615A] leading-relaxed">
              Currently supported vision classes: longitudinal crack, alligator crack, pothole,
              road marking damage, and garbage. AI suggestions are optional — you can always
              change the category before submitting.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
