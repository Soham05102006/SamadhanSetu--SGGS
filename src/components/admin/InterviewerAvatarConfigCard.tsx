"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Image as ImageIcon, RefreshCw, Upload } from "lucide-react";

interface AvatarStatusPayload {
  configured: boolean;
  valid: boolean;
  avatarUrl: string | null;
  mimeType: string | null;
  fileSizeBytes: number | null;
  width: number | null;
  height: number | null;
  updatedAt: string | null;
  error: string | null;
}

const ALLOWED_TYPES = new Set(["image/png", "image/jpeg", "image/webp"]);

export function InterviewerAvatarConfigCard({
  showToast,
}: {
  showToast?: (type: "ok" | "err", msg: string) => void;
}) {
  const [status, setStatus] = useState<AvatarStatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [imgBroken, setImgBroken] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMeta, setPreviewMeta] = useState<{ width: number; height: number } | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    setImgBroken(false);
    try {
      const res = await fetch("/api/interviewer/avatar", { cache: "no-store" });
      const data = (await res.json()) as AvatarStatusPayload;
      setStatus(data);
    } catch {
      setStatus({
        configured: false,
        valid: false,
        avatarUrl: null,
        mimeType: null,
        fileSizeBytes: null,
        width: null,
        height: null,
        updatedAt: null,
        error: "Unable to verify avatar configuration.",
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handleSelectFile(file: File | undefined) {
    setValidationError(null);
    if (!file) return;
    if (!ALLOWED_TYPES.has(file.type.toLowerCase())) {
      setValidationError("Invalid file type. Please select a PNG, JPG, JPEG, or WebP image.");
      return;
    }
    if (file.size < 256 || file.size > 5 * 1024 * 1024) {
      setValidationError("Avatar image size must be between 256 bytes and 5 MB.");
      return;
    }

    const objUrl = URL.createObjectURL(file);
    const img = new window.Image();
    img.onload = () => {
      if (
        img.naturalWidth < 128 ||
        img.naturalHeight < 128 ||
        img.naturalWidth > 4096 ||
        img.naturalHeight > 4096
      ) {
        URL.revokeObjectURL(objUrl);
        setValidationError(
          `Image dimensions (${img.naturalWidth}x${img.naturalHeight}) must be between 128x128 and 4096x4096.`
        );
        return;
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setSelectedFile(file);
      setPreviewUrl(objUrl);
      setPreviewMeta({ width: img.naturalWidth, height: img.naturalHeight });
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      setValidationError("Selected file could not be decoded as a valid image.");
    };
    img.src = objUrl;
  }

  async function handleSaveUpload() {
    if (!selectedFile) {
      setValidationError("Please choose a valid female avatar image first.");
      return;
    }
    setUploading(true);
    setValidationError(null);
    try {
      const fd = new FormData();
      fd.append("file", selectedFile);
      const res = await fetch("/api/interviewer/avatar", {
        method: "POST",
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data.error || "Failed to upload avatar image.";
        setValidationError(msg);
        showToast?.("err", msg);
        return;
      }
      if (previewUrl) URL.revokeObjectURL(previewUrl);
      setPreviewUrl(null);
      setSelectedFile(null);
      setPreviewMeta(null);
      if (inputRef.current) inputRef.current.value = "";
      setStatus(data as AvatarStatusPayload);
      setImgBroken(false);
      showToast?.("ok", "AI Virtual Interviewer avatar image saved and validated.");
    } catch {
      const msg = "Network error uploading avatar image.";
      setValidationError(msg);
      showToast?.("err", msg);
    } finally {
      setUploading(false);
    }
  }

  async function handleResetToAnimated() {
    setUploading(true);
    setValidationError(null);
    try {
      const res = await fetch("/api/interviewer/avatar", { method: "DELETE" });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        const msg = json.error || "Failed to switch back to Animated 2D Girl Avatar.";
        setValidationError(msg);
        showToast?.("err", msg);
        return;
      }
      setSelectedFile(null);
      if (previewUrl) {
        URL.revokeObjectURL(previewUrl);
        setPreviewUrl(null);
      }
      setPreviewMeta(null);
      await loadStatus();
      showToast?.("ok", "Switched back to built-in 60fps Animated 2D Girl Avatar.");
    } catch {
      const msg = "Network error switching avatar mode.";
      setValidationError(msg);
      showToast?.("err", msg);
    } finally {
      setUploading(false);
    }
  }

  const displayUrl = previewUrl || (!imgBroken ? status?.avatarUrl : null);
  const isReady = Boolean(status?.valid && status.avatarUrl && !imgBroken);

  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4 sm:p-5 space-y-4 text-xs">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <span
              className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                isReady
                  ? "bg-emerald-100 text-emerald-900 border border-emerald-300"
                  : "bg-blue-100 text-blue-900 border border-blue-300"
              }`}
            >
              {isReady ? "CUSTOM AVATAR ACTIVE" : "ANIMATED 2D GIRL AVATAR ACTIVE"}
            </span>
          </div>
          <h3 className="text-sm font-bold text-[#142B4A] mt-1 flex items-center gap-1.5">
            <ImageIcon className="w-4 h-4 text-[#D9561F]" />
            AI Virtual Interviewer — Exchangeable Female Avatar Configuration
          </h3>
          <p className="text-[11px] text-[#64748B]">
            Citizens see the built-in 60fps animated 2D girl avatar (eye blinking, gaze, breathing &amp; lip-sync) by default, or you can upload a custom female image (PNG, JPG, JPEG, WebP) to exchange it anytime.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void loadStatus()}
          className="h-8 px-3 rounded border border-slate-200 bg-[#F8FAFC] hover:bg-slate-100 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          Verify Storage
        </button>
      </div>

      {imgBroken && !previewUrl && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-amber-900 font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 text-amber-700" />
          <span>
            Custom avatar image URL is inaccessible — citizens are automatically using the built-in 60fps Animated 2D Girl Avatar. Re-upload or switch back to default.
          </span>
        </div>
      )}

      {validationError && (
        <div className="rounded-lg border border-rose-300 bg-rose-50 px-3 py-2 text-rose-900 font-semibold">
          {validationError}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-center">
        <div className="md:col-span-4">
          <div className="aspect-[4/3] w-full max-w-[260px] rounded-xl border border-slate-200 bg-[#FDF8F3] overflow-hidden flex items-center justify-center relative">
            {displayUrl ? (
              <img
                src={displayUrl}
                alt="AI Virtual Interviewer Female Avatar"
                onError={() => {
                  if (!previewUrl) setImgBroken(true);
                }}
                onLoad={() => setImgBroken(false)}
                className="w-full h-full object-cover object-top"
              />
            ) : (
              <div className="p-4 text-center text-[11px] text-[#64748B] space-y-1">
                <ImageIcon className="w-6 h-6 mx-auto text-[#2F6B4F]" />
                <div className="font-semibold text-[#142B4A]">Animated 2D Girl Avatar</div>
                <div>60fps blinking, breathing &amp; lip-sync active</div>
              </div>
            )}
            {previewUrl && (
              <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold border border-amber-300">
                Unsaved Preview
              </span>
            )}
          </div>
        </div>

        <div className="md:col-span-8 space-y-3">
          {status?.valid && !previewUrl && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-emerald-950 space-y-0.5 text-[11px]">
              <div className="font-bold flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-700" />
                Active Persisted Avatar
              </div>
              <div>
                Type: <strong>{status.mimeType}</strong> • Dimensions:{" "}
                <strong>{status.width}×{status.height}</strong> • Size:{" "}
                <strong>{Math.round((status.fileSizeBytes ?? 0) / 1024)} KB</strong>
              </div>
              {status.updatedAt && (
                <div>Updated: {new Date(status.updatedAt).toLocaleString()}</div>
              )}
            </div>
          )}

          {previewMeta && (
            <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-2.5 text-[11px] text-blue-950">
              Preview validated: <strong>{selectedFile?.name}</strong> ({previewMeta.width}×{previewMeta.height}, {Math.round((selectedFile?.size ?? 0) / 1024)} KB). Click <strong>Save Avatar Image</strong> to persist.
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            <input
              ref={inputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
              onChange={(e) => handleSelectFile(e.target.files?.[0])}
              className="hidden"
            />
            <button
              type="button"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
              className="h-9 px-4 rounded-lg bg-[#D9561F] hover:bg-[#C24A18] text-white font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Upload className="w-4 h-4" />
              {status?.valid ? "Replace Avatar Image" : "Upload Avatar Image"}
            </button>

            {selectedFile && (
              <button
                type="button"
                disabled={uploading}
                onClick={() => void handleSaveUpload()}
                className="h-9 px-4 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold cursor-pointer disabled:opacity-50"
              >
                {uploading ? "Saving..." : "Save Avatar Image"}
              </button>
            )}

            {status?.configured && (
              <button
                type="button"
                disabled={uploading}
                onClick={() => void handleResetToAnimated()}
                className="h-9 px-3.5 rounded-lg border border-slate-300 bg-slate-50 hover:bg-slate-100 text-[#142B4A] font-semibold cursor-pointer disabled:opacity-50"
              >
                Use Animated 2D Girl Avatar
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
