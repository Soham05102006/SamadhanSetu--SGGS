"use client";

import React from "react";
import { AlertTriangle, Upload } from "lucide-react";
import type { AvatarState } from "@/lib/interviewer/types";

interface InterviewerAvatarDisplayProps {
  avatarUrl: string | null;
  avatarValid: boolean;
  avatarError: string | null;
  avatarState: AvatarState;
  loading?: boolean;
  onImageLoaded: () => void;
  onImageError: () => void;
  onUploadClick?: () => void;
  canUpload?: boolean;
}

export function InterviewerAvatarDisplay({
  avatarUrl,
  avatarValid,
  avatarError,
  avatarState,
  loading = false,
  onImageLoaded,
  onImageError,
  onUploadClick,
  canUpload = false,
}: InterviewerAvatarDisplayProps) {
  if (loading) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-xs text-[#7A7068]">
        <div className="w-16 h-16 rounded-full border-4 border-[#E9DDD0] border-t-[#D9561F] animate-spin mb-3" />
        <p className="font-semibold text-[#15110E]">Verifying AI Interviewer Avatar...</p>
      </div>
    );
  }

  if (!avatarUrl || !avatarValid) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center space-y-3 bg-rose-50/70">
        <div className="w-12 h-12 rounded-full bg-rose-100 border border-rose-300 flex items-center justify-center text-rose-700">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="space-y-1 max-w-sm">
          <p className="text-sm font-bold text-rose-900">
            AI Interviewer Avatar Image Required — Please Upload the Girl Avatar Image.
          </p>
          {avatarError && (
            <p className="text-xs text-rose-700">{avatarError}</p>
          )}
        </div>
        {canUpload && onUploadClick ? (
          <button
            type="button"
            onClick={onUploadClick}
            className="px-4 py-2.5 rounded-[10px] bg-[#D9561F] hover:bg-[#C24A18] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Upload className="w-4 h-4" />
            Upload Avatar Image
          </button>
        ) : (
          <p className="text-[11px] text-[#64748B]">
            An administrator must upload the female AI avatar image in Admin → AI Continuous Learning before interviews can begin.
          </p>
        )}
      </div>
    );
  }

  const ringClass =
    avatarState === "SPEAKING"
      ? "ring-4 ring-[#D9561F]/40"
      : avatarState === "LISTENING"
        ? "ring-4 ring-[#2F6B4F]/40"
        : avatarState === "THINKING"
          ? "ring-4 ring-amber-400/50 animate-pulse"
          : "";

  const motionAnimation =
    avatarState === "SPEAKING"
      ? "avatarSpeakBob 1.1s ease-in-out infinite"
      : avatarState === "LISTENING"
        ? "avatarListenTilt 2.8s ease-in-out infinite"
        : "avatarIdleBreathe 4.2s ease-in-out infinite";

  return (
    <div className="relative w-full h-full flex items-center justify-center overflow-hidden bg-gradient-to-b from-[#FDF8F3] to-[#F7ECDF]">
      <style>{`
        @keyframes avatarIdleBreathe {
          0%, 100% { transform: translateY(0px) scale(1.01) rotate(0deg); }
          50% { transform: translateY(-3px) scale(1.022) rotate(0.4deg); }
        }
        @keyframes avatarSpeakBob {
          0%, 100% { transform: translateY(0px) scale(1.02) rotate(-0.6deg); }
          25% { transform: translateY(-4px) scale(1.032) rotate(0.6deg); }
          50% { transform: translateY(-1px) scale(1.025) rotate(-0.4deg); }
          75% { transform: translateY(-3px) scale(1.03) rotate(0.5deg); }
        }
        @keyframes avatarListenTilt {
          0%, 100% { transform: translateY(0px) scale(1.015) rotate(-1deg); }
          50% { transform: translateY(-2px) scale(1.022) rotate(1.2deg); }
        }
      `}</style>
      <div className={`relative w-full h-full overflow-hidden transition-all ${ringClass}`}>
        <img
          src={avatarUrl}
          alt="Samadhan Setu AI Virtual Grievance Interviewer"
          onLoad={onImageLoaded}
          onError={onImageError}
          style={{ animation: motionAnimation }}
          className="w-full h-full object-cover object-top will-change-transform"
        />
        {avatarState === "SPEAKING" && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-[#D9561F]/25 to-transparent flex items-end justify-center pb-2.5 gap-1"
          >
            <span className="w-1.5 h-3 rounded-full bg-[#D9561F] animate-bounce" />
            <span className="w-1.5 h-5 rounded-full bg-[#D9561F] animate-bounce [animation-delay:100ms]" />
            <span className="w-1.5 h-4 rounded-full bg-[#D9561F] animate-bounce [animation-delay:200ms]" />
          </div>
        )}
      </div>
    </div>
  );
}
