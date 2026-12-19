"use client";

import React, { useEffect, useRef, useState } from "react";
import { Camera, Check, Loader2, Trash2, Upload, X } from "lucide-react";
import {
  ALLOWED_AVATAR_EXT,
  ALLOWED_AVATAR_MIMES,
  MAX_AVATAR_BYTES,
} from "@/components/profile/ProfileValidation";

interface ProfileAvatarProps {
  fullName: string;
  avatarUrl: string | null;
  readOnly?: boolean;
  labels: {
    uploadPhoto: string;
    changePhoto: string;
    removePhoto: string;
    savePhoto: string;
    cancelPhoto: string;
    photoHint: string;
  };
  onUpload: (file: File) => Promise<void>;
  onRemove: () => Promise<void>;
}

function getInitials(name: string): string {
  const clean = name.split(/\s*[—–]\s*/)[0]?.replace(/\s*\(Demo\)\s*/gi, "").trim() || name;
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "SS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function ProfileAvatar({
  fullName,
  avatarUrl,
  readOnly = false,
  labels,
  onUpload,
  onRemove,
}: ProfileAvatarProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [pendingFile, setPendingFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  function handleSelectFile(e: React.ChangeEvent<HTMLInputElement>) {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_AVATAR_MIMES.has(file.type) && !ALLOWED_AVATAR_EXT.test(file.name)) {
      setError("Please select a valid JPG, PNG, or WebP image.");
      e.target.value = "";
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setError("Profile picture must be 2 MB or smaller.");
      e.target.value = "";
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPendingFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  }

  function handleCancelPreview() {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPendingFile(null);
    setError(null);
    if (inputRef.current) inputRef.current.value = "";
  }

  async function handleSaveUpload() {
    if (!pendingFile || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onUpload(pendingFile);
      handleCancelPreview();
    } catch (err) {
      setError((err as Error).message || "Failed to upload photo.");
    } finally {
      setBusy(false);
    }
  }

  async function handleRemoveAvatar() {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await onRemove();
      handleCancelPreview();
    } catch (err) {
      setError((err as Error).message || "Failed to remove photo.");
    } finally {
      setBusy(false);
    }
  }

  const displayedSrc = previewUrl || avatarUrl;
  const initials = getInitials(fullName);

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-4">
        <div className="relative w-20 h-20 rounded-2xl bg-[#142B49] border-2 border-[#E2E8F0] overflow-hidden flex items-center justify-center shrink-0 shadow-xs">
          {displayedSrc ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={displayedSrc}
              alt={`${fullName} profile picture`}
              className="w-full h-full object-cover"
            />
          ) : (
            <span className="font-heading text-xl font-bold text-white tracking-tight select-none">
              {initials}
            </span>
          )}
          {!readOnly && (
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={busy}
              aria-label={avatarUrl ? labels.changePhoto : labels.uploadPhoto}
              className="absolute bottom-1 right-1 w-7 h-7 rounded-lg bg-white/95 hover:bg-white text-[#142B49] border border-[#E2E8F0] shadow-xs flex items-center justify-center cursor-pointer transition-colors"
            >
              <Camera className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        {!readOnly && (
          <div className="space-y-1.5">
            <input
              ref={inputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
              onChange={handleSelectFile}
              className="sr-only"
              aria-label="Choose profile image"
            />

            {pendingFile ? (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveUpload}
                  disabled={busy}
                  className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#0D9488] hover:bg-teal-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {busy ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                  <span>{labels.savePhoto}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCancelPreview}
                  disabled={busy}
                  className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#64748B] border border-[#E2E8F0] text-xs font-semibold cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{labels.cancelPhoto}</span>
                </button>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={busy}
                  className="h-8 inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#142B49] border border-[#E2E8F0] text-xs font-semibold cursor-pointer transition-colors"
                >
                  <Upload className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                  <span>{avatarUrl ? labels.changePhoto : labels.uploadPhoto}</span>
                </button>
                {avatarUrl && (
                  <button
                    type="button"
                    onClick={handleRemoveAvatar}
                    disabled={busy}
                    className="h-8 inline-flex items-center gap-1 px-2.5 rounded-lg bg-white hover:bg-red-50 text-[#DC2626] border border-[#E2E8F0] hover:border-red-200 text-xs font-semibold cursor-pointer transition-colors"
                  >
                    {busy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{labels.removePhoto}</span>
                  </button>
                )}
              </div>
            )}
            <p className="text-[11px] text-[#64748B]">{labels.photoHint}</p>
          </div>
        )}
      </div>

      {error && (
        <p role="alert" className="text-xs font-medium text-[#DC2626]">
          {error}
        </p>
      )}
    </div>
  );
}
