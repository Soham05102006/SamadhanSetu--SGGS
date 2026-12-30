"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Columns2,
  AlertCircle,
  Loader2,
  Maximize2,
  SlidersHorizontal,
  Trash2,
  Upload,
  X,
  XCircle,
} from "lucide-react";

export type WorkPhotoCategory = "BEFORE" | "PROGRESS" | "AFTER";

export interface WorkPhotoDTO {
  photo_id: string;
  grievance_id: string;
  category: WorkPhotoCategory;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  description: string;
  uploaded_by_user_id: string;
  uploaded_by_role: string;
  uploaded_at: string;
  verification_status: "PENDING" | "APPROVED" | "REJECTED" | "MORE_PHOTOS_REQUESTED";
  verified_by_officer_id: string | null;
  verified_by_name: string | null;
  verified_at: string | null;
  verification_note: string | null;
  url: string;
}

interface SummaryPayload {
  beforeCount: number;
  progressCount: number;
  afterCount: number;
  hasApprovedAfter: boolean;
  latestVerificationStatus: string | null;
  latestVerificationNote: string | null;
  latestVerifiedAt: string | null;
  latestVerifiedBy: string | null;
}

function verificationBadgeClass(status: string) {
  switch (status) {
    case "APPROVED":
      return "bg-emerald-50 text-emerald-800 border-emerald-200";
    case "REJECTED":
      return "bg-red-50 text-red-800 border-red-200";
    case "MORE_PHOTOS_REQUESTED":
      return "bg-amber-50 text-amber-800 border-amber-200";
    default:
      return "bg-slate-100 text-slate-700 border-slate-200";
  }
}

export function WorkPhotoDocumentation({
  grievanceId,
  mode,
  onUpdated,
  onRequestDispute,
}: {
  grievanceId: string;
  mode: "CITIZEN" | "STAFF" | "OFFICER";
  onUpdated?: () => Promise<void> | void;
  onRequestDispute?: () => void;
}) {
  const [photos, setPhotos] = useState<WorkPhotoDTO[]>([]);
  const [summary, setSummary] = useState<SummaryPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Comparison mode
  const [compareMode, setCompareMode] = useState<"slider" | "side_by_side">("slider");
  const [sliderPct, setSliderPct] = useState(50);
  const [selectedBeforeIdx, setSelectedBeforeIdx] = useState(0);
  const [selectedAfterIdx, setSelectedAfterIdx] = useState(0);

  // Fullscreen viewer
  const [fullscreenIdx, setFullscreenIdx] = useState<number | null>(null);

  // Upload state
  const [uploadCat, setUploadCat] = useState<WorkPhotoCategory>(
    mode === "CITIZEN" ? "BEFORE" : "AFTER"
  );
  const [description, setDescription] = useState("");
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // Officer verification state
  const [verifyNote, setVerifyNote] = useState("");
  const [verifying, setVerifying] = useState(false);

  const loadPhotos = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/grievances/${encodeURIComponent(grievanceId)}/work-photos`,
        { cache: "no-store" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to load work documentation.");
      setPhotos(data.photos ?? []);
      setSummary(data.summary ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load work documentation.");
    } finally {
      setLoading(false);
    }
  }, [grievanceId]);

  useEffect(() => {
    void loadPhotos();
  }, [loadPhotos]);

  // Escape key closes fullscreen viewer
  useEffect(() => {
    if (fullscreenIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullscreenIdx(null);
      if (e.key === "ArrowRight") setFullscreenIdx((i) => (i === null ? null : (i + 1) % photos.length));
      if (e.key === "ArrowLeft") setFullscreenIdx((i) => (i === null ? null : (i - 1 + photos.length) % photos.length));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreenIdx, photos.length]);

  const previewUrls = useMemo(
    () => pendingFiles.map((f) => URL.createObjectURL(f)),
    [pendingFiles]
  );

  useEffect(() => {
    return () => {
      previewUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [previewUrls]);

  const beforePhotos = useMemo(() => photos.filter((p) => p.category === "BEFORE"), [photos]);
  const progressPhotos = useMemo(() => photos.filter((p) => p.category === "PROGRESS"), [photos]);
  const afterPhotos = useMemo(() => photos.filter((p) => p.category === "AFTER"), [photos]);

  const activeBefore = beforePhotos[selectedBeforeIdx] ?? beforePhotos[0] ?? null;
  const activeAfter = afterPhotos[selectedAfterIdx] ?? afterPhotos[0] ?? null;

  const handleSelectFiles = (fileList: FileList | null) => {
    if (!fileList) return;
    setError(null);
    const allowed = new Set(["image/jpeg", "image/jpg", "image/png", "image/webp"]);
    const next = [...pendingFiles];
    for (const f of Array.from(fileList)) {
      if (!allowed.has(f.type.toLowerCase()) && !/\.(jpe?g|png|webp)$/i.test(f.name)) {
        setError(`"${f.name}" is unsupported. Only JPG, JPEG, PNG, and WEBP are allowed.`);
        continue;
      }
      if (f.size > 5 * 1024 * 1024) {
        setError(`"${f.name}" exceeds 5 MB limit.`);
        continue;
      }
      if (next.length >= 6) {
        setError("Maximum 6 photos per upload batch.");
        break;
      }
      next.push(f);
    }
    setPendingFiles(next);
  };

  const handleUpload = async () => {
    if (pendingFiles.length === 0) return;
    setUploading(true);
    setUploadProgress(20);
    setError(null);
    setNotice(null);

    try {
      const form = new FormData();
      form.append("category", uploadCat);
      form.append("description", description.trim());
      pendingFiles.forEach((f) => form.append("photos", f));

      setUploadProgress(55);
      const res = await fetch(
        `/api/grievances/${encodeURIComponent(grievanceId)}/work-photos`,
        { method: "POST", body: form }
      );
      setUploadProgress(90);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed.");

      setPhotos(data.photos ?? []);
      setSummary(data.summary ?? null);
      setPendingFiles([]);
      setDescription("");
      setUploadProgress(100);
      setNotice(`Uploaded ${pendingFiles.length} ${uploadCat} photograph(s) successfully.`);
      await onUpdated?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Upload failed.");
    } finally {
      setUploading(false);
      setTimeout(() => setUploadProgress(0), 600);
    }
  };

  const handleVerify = async (action: "APPROVE" | "REJECT" | "REQUEST_MORE_PHOTOS") => {
    if ((action === "REJECT" || action === "REQUEST_MORE_PHOTOS") && !verifyNote.trim()) {
      setError("Please enter a reason or instructions before rejecting or requesting more photos.");
      return;
    }
    setVerifying(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(
        `/api/grievances/${encodeURIComponent(grievanceId)}/work-photos`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action, note: verifyNote.trim() }),
        }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Verification failed.");
      setPhotos(data.photos ?? []);
      setSummary(data.summary ?? null);
      setVerifyNote("");
      setNotice(
        action === "APPROVE"
          ? "After-work completion evidence approved."
          : action === "REJECT"
            ? "Work evidence rejected with feedback."
            : "Additional photographs requested from field staff."
      );
      await onUpdated?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Verification failed.");
    } finally {
      setVerifying(false);
    }
  };

  return (
    <section className="rounded-2xl border border-[#E7DDD1] bg-[#FFFCF7] p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#EFE5DA] pb-3">
        <div>
          <h3 className="flex items-center gap-2 font-serif text-base font-bold text-[#25221F]">
            <Camera className="h-4 w-4 text-[#C65325]" />
            Work Documentation (Before &amp; After Photos)
          </h3>
          <p className="text-xs text-[#6E655D] mt-0.5">
            {beforePhotos.length} Before &bull; {progressPhotos.length} Site Inspection &bull; {afterPhotos.length} After Work
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {summary?.latestVerificationStatus && (
            <span
              className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${verificationBadgeClass(
                summary.latestVerificationStatus
              )}`}
            >
              Evidence: {summary.latestVerificationStatus.replaceAll("_", " ")}
            </span>
          )}
          {mode === "CITIZEN" && afterPhotos.length > 0 && onRequestDispute && (
            <button
              type="button"
              onClick={onRequestDispute}
              className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100 transition"
            >
              Dispute Incomplete Work
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {notice && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* Verification metadata banner for Citizen & Staff */}
      {summary?.latestVerifiedAt && (
        <div className="rounded-xl border border-[#E7DDD1] bg-white px-3.5 py-2.5 text-xs text-[#3D3732] space-y-1">
          <div className="font-semibold">
            Officer Verification: {summary.latestVerificationStatus?.replaceAll("_", " ")}
            {summary.latestVerifiedBy ? ` by ${summary.latestVerifiedBy}` : ""} on{" "}
            {new Date(summary.latestVerifiedAt).toLocaleString()}
          </div>
          {summary.latestVerificationNote && (
            <div className="text-[#6E655D]">Remarks: {summary.latestVerificationNote}</div>
          )}
          {activeAfter?.description && (
            <div className="text-[#25221F]">
              <strong>Work Completion Summary:</strong> {activeAfter.description}
            </div>
          )}
        </div>
      )}

      {loading ? (
        <div className="py-8 text-center text-xs text-[#6E655D]">
          <Loader2 className="mx-auto h-5 w-5 animate-spin text-[#C65325] mb-1.5" />
          Loading work photographs...
        </div>
      ) : (
        <>
          {/* Before & After Interactive Comparison */}
          {activeBefore && activeAfter && (
            <div className="rounded-xl border border-[#E7DDD1] bg-white p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#25221F]">
                  Before &amp; After Visual Comparison
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setCompareMode("slider")}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      compareMode === "slider"
                        ? "bg-[#C65325] text-white"
                        : "border border-[#DFD2C3] bg-[#FFFCF7] text-[#4B453F]"
                    }`}
                  >
                    <SlidersHorizontal className="h-3 w-3" /> Slider
                  </button>
                  <button
                    type="button"
                    onClick={() => setCompareMode("side_by_side")}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition ${
                      compareMode === "side_by_side"
                        ? "bg-[#C65325] text-white"
                        : "border border-[#DFD2C3] bg-[#FFFCF7] text-[#4B453F]"
                    }`}
                  >
                    <Columns2 className="h-3 w-3" /> Side-by-Side
                  </button>
                </div>
              </div>

              {compareMode === "slider" ? (
                <div className="space-y-2">
                  <div className="relative h-64 sm:h-72 w-full overflow-hidden rounded-xl border border-[#E7DDD1] bg-[#FAF5EE] select-none">
                    {/* AFTER base image */}
                    <img
                      src={activeAfter.url}
                      alt="After work"
                      className="absolute inset-0 h-full w-full object-contain"
                    />
                    {/* BEFORE clipped overlay */}
                    <div
                      className="absolute inset-0 overflow-hidden"
                      style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                    >
                      <img
                        src={activeBefore.url}
                        alt="Before work"
                        className="h-full w-full object-contain bg-[#FAF5EE]"
                      />
                    </div>
                    <div
                      className="absolute top-0 bottom-0 w-0.5 bg-[#C65325] shadow"
                      style={{ left: `${sliderPct}%` }}
                    />
                    <span className="absolute left-2.5 top-2.5 rounded bg-black/65 px-2 py-0.5 text-[10px] font-bold text-white">
                      BEFORE
                    </span>
                    <span className="absolute right-2.5 top-2.5 rounded bg-emerald-700/85 px-2 py-0.5 text-[10px] font-bold text-white">
                      AFTER
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={sliderPct}
                    onChange={(e) => setSliderPct(Number(e.target.value))}
                    aria-label="Before and After comparison slider"
                    className="w-full accent-[#C65325]"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-xl border border-[#E7DDD1] bg-[#FAF5EE] p-2">
                    <div className="text-[11px] font-bold text-[#6E655D] mb-1">BEFORE WORK</div>
                    <img
                      src={activeBefore.url}
                      alt="Before work"
                      className="h-52 w-full rounded-lg object-contain bg-white"
                    />
                  </div>
                  <div className="rounded-xl border border-[#E7DDD1] bg-[#FAF5EE] p-2">
                    <div className="text-[11px] font-bold text-emerald-800 mb-1">AFTER WORK</div>
                    <img
                      src={activeAfter.url}
                      alt="After work"
                      className="h-52 w-full rounded-lg object-contain bg-white"
                    />
                  </div>
                </div>
              )}

              {(beforePhotos.length > 1 || afterPhotos.length > 1) && (
                <div className="flex flex-wrap gap-3 text-[11px] text-[#6E655D]">
                  {beforePhotos.length > 1 && (
                    <label className="flex items-center gap-1.5">
                      <span>Before:</span>
                      <select
                        value={selectedBeforeIdx}
                        onChange={(e) => setSelectedBeforeIdx(Number(e.target.value))}
                        className="rounded border border-[#DFD2C3] px-2 py-0.5 bg-white"
                      >
                        {beforePhotos.map((p, idx) => (
                          <option key={p.photo_id} value={idx}>
                            #{idx + 1} {p.original_name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  {afterPhotos.length > 1 && (
                    <label className="flex items-center gap-1.5">
                      <span>After:</span>
                      <select
                        value={selectedAfterIdx}
                        onChange={(e) => setSelectedAfterIdx(Number(e.target.value))}
                        className="rounded border border-[#DFD2C3] px-2 py-0.5 bg-white"
                      >
                        {afterPhotos.map((p, idx) => (
                          <option key={p.photo_id} value={idx}>
                            #{idx + 1} {p.original_name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Gallery with Thumbnails */}
          {photos.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#DFD2C3] bg-white p-5 text-center text-xs text-[#756C63]">
              No work documentation photographs uploaded yet.
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
              {photos.map((p, idx) => (
                <div
                  key={p.photo_id}
                  className="group rounded-xl border border-[#E7DDD1] bg-white overflow-hidden shadow-2xs hover:border-[#C65325] transition"
                >
                  <button
                    type="button"
                    onClick={() => setFullscreenIdx(idx)}
                    className="relative block h-28 w-full bg-[#FAF5EE] overflow-hidden cursor-pointer"
                  >
                    <img
                      src={p.url}
                      alt={`${p.category} - ${p.original_name}`}
                      className="h-full w-full object-cover group-hover:scale-105 transition"
                    />
                    <span className="absolute left-1.5 top-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[9px] font-bold text-white">
                      {p.category}
                    </span>
                    <span className="absolute right-1.5 bottom-1.5 rounded bg-white/90 p-1 text-[#25221F] opacity-0 group-hover:opacity-100 transition">
                      <Maximize2 className="h-3 w-3" />
                    </span>
                  </button>
                  <div className="p-2 space-y-1 text-[11px]">
                    <div className="truncate font-semibold text-[#25221F]">{p.original_name}</div>
                    {p.description && (
                      <div className="line-clamp-2 text-[10px] text-[#6E655D]">{p.description}</div>
                    )}
                    {p.category !== "BEFORE" && (
                      <span
                        className={`inline-block rounded-full border px-1.5 py-0.5 text-[9px] font-bold ${verificationBadgeClass(
                          p.verification_status
                        )}`}
                      >
                        {p.verification_status}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Upload Form (Staff / Officer / Citizen BEFORE) */}
          <div className="rounded-xl border border-[#E7DDD1] bg-white p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#25221F]">
                {mode === "CITIZEN" ? "Add Before-Work Photographs" : "Upload Work Documentation"}
              </span>
              {mode !== "CITIZEN" && (
                <select
                  value={uploadCat}
                  onChange={(e) => setUploadCat(e.target.value as WorkPhotoCategory)}
                  className="rounded-lg border border-[#DFD2C3] bg-[#FFFCF7] px-2.5 py-1 text-xs font-semibold text-[#25221F]"
                >
                  <option value="PROGRESS">Site Inspection (PROGRESS)</option>
                  <option value="AFTER">Completed Work (AFTER)</option>
                  {mode === "OFFICER" && <option value="BEFORE">Before Work (BEFORE)</option>}
                </select>
              )}
            </div>

            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                uploadCat === "AFTER"
                  ? "Describe completed work (e.g. Pipeline joint sealed and pressure-tested)..."
                  : "Add photograph description..."
              }
              className="w-full rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-2 text-xs text-[#25221F]"
            />

            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-1.5 rounded-xl border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-2 text-xs font-semibold text-[#25221F] hover:border-[#C65325] cursor-pointer">
                <Upload className="h-3.5 w-3.5 text-[#C65325]" />
                Select JPG / PNG / WEBP
                <input
                  type="file"
                  multiple
                  accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                  onChange={(e) => {
                    handleSelectFiles(e.target.files);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </label>

              {pendingFiles.length > 0 && (
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => void handleUpload()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#C65325] px-4 py-2 text-xs font-semibold text-white hover:bg-[#AE451C] disabled:opacity-60 transition"
                >
                  {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Camera className="h-3.5 w-3.5" />}
                  Upload {pendingFiles.length} Photo(s)
                </button>
              )}
            </div>

            {uploading && uploadProgress > 0 && (
              <div className="h-1.5 w-full rounded-full bg-[#F3ECE3] overflow-hidden">
                <div
                  className="h-full bg-[#C65325] transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            )}

            {pendingFiles.length > 0 && (
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                {pendingFiles.map((f, idx) => (
                  <div key={`${f.name}-${idx}`} className="relative rounded-lg border border-[#E7DDD1] overflow-hidden bg-[#FAF5EE]">
                    <img
                      src={previewUrls[idx]}
                      alt={f.name}
                      className="h-16 w-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setPendingFiles((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute right-1 top-1 rounded-full bg-black/70 p-0.5 text-white hover:bg-red-600"
                      aria-label={`Remove ${f.name}`}
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Officer Evidence Verification Controls */}
          {mode === "OFFICER" && (progressPhotos.length > 0 || afterPhotos.length > 0) && (
            <div className="rounded-xl border border-[#F2D5C8] bg-[#FFF8F4] p-3.5 space-y-2.5">
              <div className="text-xs font-bold text-[#25221F]">
                Officer Verification of Work Completion Evidence
              </div>
              <textarea
                rows={2}
                value={verifyNote}
                onChange={(e) => setVerifyNote(e.target.value)}
                placeholder="Enter verification remarks (required when rejecting or requesting additional photos)..."
                className="w-full rounded-xl border border-[#DFD2C3] bg-white px-3 py-2 text-xs text-[#25221F]"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => void handleVerify("APPROVE")}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Approve Completion Evidence
                </button>
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => void handleVerify("REQUEST_MORE_PHOTOS")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                >
                  Request Additional Photos
                </button>
                <button
                  type="button"
                  disabled={verifying}
                  onClick={() => void handleVerify("REJECT")}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-3.5 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100 disabled:opacity-60"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Reject Evidence
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Full-Screen Image Viewer */}
      {fullscreenIdx !== null && photos[fullscreenIdx] && (
        <div
          className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-black/85 p-4"
          onClick={() => setFullscreenIdx(null)}
        >
          <div className="flex w-full max-w-5xl items-center justify-between text-white mb-3" onClick={(e) => e.stopPropagation()}>
            <div className="text-xs">
              <span className="rounded bg-[#C65325] px-2 py-0.5 font-bold mr-2">
                {photos[fullscreenIdx].category}
              </span>
              {photos[fullscreenIdx].original_name}
              {photos[fullscreenIdx].description ? ` — ${photos[fullscreenIdx].description}` : ""}
            </div>
            <button
              type="button"
              onClick={() => setFullscreenIdx(null)}
              className="rounded-lg p-1.5 hover:bg-white/20"
              aria-label="Close full-screen viewer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="relative flex items-center justify-center max-h-[80vh] w-full max-w-5xl" onClick={(e) => e.stopPropagation()}>
            {photos.length > 1 && (
              <button
                type="button"
                onClick={() => setFullscreenIdx((fullscreenIdx - 1 + photos.length) % photos.length)}
                className="absolute left-2 rounded-full bg-black/60 p-2 text-white hover:bg-black"
                aria-label="Previous image"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
            )}
            <img
              src={photos[fullscreenIdx].url}
              alt={photos[fullscreenIdx].original_name}
              className="max-h-[78vh] max-w-full rounded-xl object-contain"
            />
            {photos.length > 1 && (
              <button
                type="button"
                onClick={() => setFullscreenIdx((fullscreenIdx + 1) % photos.length)}
                className="absolute right-2 rounded-full bg-black/60 p-2 text-white hover:bg-black"
                aria-label="Next image"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
