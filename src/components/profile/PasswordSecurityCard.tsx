"use client";

import React, { useMemo, useState } from "react";
import { CheckCircle2, Eye, EyeOff, Info, KeyRound, Loader2, Shield } from "lucide-react";
import { evaluatePasswordRules } from "@/components/profile/ProfileValidation";
import type { StaffProfileData } from "@/lib/types";

interface PasswordSecurityCardProps {
  profile: StaffProfileData;
  labels: {
    passwordTitle: string;
    passwordSubtitle: string;
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
    updatePassword: string;
    updatingPassword: string;
    firstTimePasswordHint: string;
    strengthLabel: string;
  };
  onUpdatePassword: (payload: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) => Promise<void>;
}

export function PasswordSecurityCard({
  profile,
  labels,
  onUpdatePassword,
}: PasswordSecurityCardProps) {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const evalResult = useMemo(() => evaluatePasswordRules(newPassword), [newPassword]);
  const passwordsMatch =
    confirmPassword.length === 0 ? true : newPassword === confirmPassword;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (profile.read_only_supervisory || busy) return;
    setLocalError(null);

    if (profile.has_password_set && !currentPassword) {
      setLocalError("Please enter your current password.");
      return;
    }
    if (!evalResult.allPassed) {
      setLocalError("Please satisfy all password complexity requirements.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setLocalError("New password and confirmation password do not match.");
      return;
    }
    if (currentPassword && currentPassword === newPassword) {
      setLocalError("New password must be different from your current password.");
      return;
    }

    setBusy(true);
    try {
      await onUpdatePassword({
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
    } catch (err) {
      setLocalError((err as Error).message || "Unable to update password.");
    } finally {
      setBusy(false);
    }
  }

  const strengthColor =
    evalResult.score <= 2
      ? "bg-[#DC2626]"
      : evalResult.score === 3
        ? "bg-[#D97706]"
        : evalResult.score === 4
          ? "bg-[#2563EB]"
          : "bg-[#059669]";

  return (
    <section
      aria-label={labels.passwordTitle}
      className="bg-white rounded-xl border border-[#E2E8F0] p-5 sm:p-6 shadow-[0_1px_2px_rgba(20,43,73,0.04)] flex flex-col justify-between"
    >
      <form onSubmit={handleSubmit} className="space-y-4" noValidate>
        <div className="flex items-start gap-3 border-b border-[#E2E8F0] pb-4">
          <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#142B49] flex items-center justify-center shrink-0">
            <KeyRound className="w-4 h-4 text-[#0D9488]" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-heading text-base font-bold text-[#172B4D]">
              {labels.passwordTitle}
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">{labels.passwordSubtitle}</p>
          </div>
        </div>

        {!profile.has_password_set && (
          <div className="rounded-lg bg-blue-50/70 border border-blue-200 px-3.5 py-2.5 text-[11px] text-[#142B49] flex items-start gap-2">
            <Info className="w-4 h-4 text-[#2563EB] shrink-0 mt-0.5" aria-hidden="true" />
            <span>{labels.firstTimePasswordHint}</span>
          </div>
        )}

        <div className="space-y-3.5">
          <div>
            <label
              htmlFor="profile-current-pw"
              className="block text-xs font-semibold text-[#172B4D] mb-1.5"
            >
              {labels.currentPassword}
              {profile.has_password_set && <span className="text-[#DC2626]"> *</span>}
            </label>
            <div className="relative">
              <input
                id="profile-current-pw"
                type={showCurrent ? "text" : "password"}
                autoComplete="current-password"
                disabled={profile.read_only_supervisory || busy}
                value={currentPassword}
                onChange={(e) => {
                  setCurrentPassword(e.target.value);
                  setLocalError(null);
                }}
                placeholder={
                  profile.has_password_set
                    ? "Enter current password or reset code"
                    : "Optional (no password set yet)"
                }
                className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] focus:bg-white focus:border-[#2563EB] pl-3 pr-10 text-sm text-[#172B4D] disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowCurrent((v) => !v)}
                aria-label={showCurrent ? "Hide current password" : "Show current password"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#142B49] cursor-pointer"
              >
                {showCurrent ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <div>
            <label
              htmlFor="profile-new-pw"
              className="block text-xs font-semibold text-[#172B4D] mb-1.5"
            >
              {labels.newPassword} <span className="text-[#DC2626]">*</span>
            </label>
            <div className="relative">
              <input
                id="profile-new-pw"
                type={showNew ? "text" : "password"}
                autoComplete="new-password"
                disabled={profile.read_only_supervisory || busy}
                value={newPassword}
                onChange={(e) => {
                  setNewPassword(e.target.value);
                  setLocalError(null);
                }}
                className="h-10 w-full rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] focus:bg-white focus:border-[#2563EB] pl-3 pr-10 text-sm text-[#172B4D] disabled:opacity-60"
              />
              <button
                type="button"
                onClick={() => setShowNew((v) => !v)}
                aria-label={showNew ? "Hide new password" : "Show new password"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#142B49] cursor-pointer"
              >
                {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {newPassword.length > 0 && (
              <div className="mt-2.5 space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-[#64748B]">{labels.strengthLabel}</span>
                  <span className="font-semibold text-[#172B4D]">
                    {evalResult.strengthLabel} ({evalResult.score}/5)
                  </span>
                </div>
                <div className="h-1.5 w-full rounded-full bg-[#E2E8F0] overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-200 ${strengthColor}`}
                    style={{ width: `${(evalResult.score / 5) * 100}%` }}
                  />
                </div>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-[11px]">
                  {evalResult.rules.map((r) => (
                    <li
                      key={r.id}
                      className={`inline-flex items-center gap-1.5 ${
                        r.passed ? "text-[#059669] font-medium" : "text-[#64748B]"
                      }`}
                    >
                      <CheckCircle2
                        className={`w-3 h-3 shrink-0 ${
                          r.passed ? "text-[#059669]" : "text-[#CBD5E1]"
                        }`}
                        aria-hidden="true"
                      />
                      <span>{r.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>

          <div>
            <label
              htmlFor="profile-confirm-pw"
              className="block text-xs font-semibold text-[#172B4D] mb-1.5"
            >
              {labels.confirmPassword} <span className="text-[#DC2626]">*</span>
            </label>
            <div className="relative">
              <input
                id="profile-confirm-pw"
                type={showConfirm ? "text" : "password"}
                autoComplete="new-password"
                disabled={profile.read_only_supervisory || busy}
                value={confirmPassword}
                onChange={(e) => {
                  setConfirmPassword(e.target.value);
                  setLocalError(null);
                }}
                className={`h-10 w-full rounded-lg border bg-[#F8FAFC] focus:bg-white pl-3 pr-10 text-sm text-[#172B4D] disabled:opacity-60 ${
                  !passwordsMatch
                    ? "border-[#DC2626]"
                    : "border-[#E2E8F0] focus:border-[#2563EB]"
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirm((v) => !v)}
                aria-label={showConfirm ? "Hide confirmation password" : "Show confirmation password"}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#64748B] hover:text-[#142B49] cursor-pointer"
              >
                {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            {!passwordsMatch && (
              <p className="text-[11px] font-medium text-[#DC2626] mt-1">
                Passwords do not match.
              </p>
            )}
          </div>
        </div>

        {localError && (
          <div
            role="alert"
            className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs font-medium text-[#DC2626]"
          >
            {localError}
          </div>
        )}

        <div className="pt-1 flex items-center justify-end">
          <button
            type="submit"
            disabled={profile.read_only_supervisory || busy || !newPassword || !confirmPassword}
            className="h-10 inline-flex items-center justify-center gap-2 px-5 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
          >
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>{labels.updatingPassword}</span>
              </>
            ) : (
              <>
                <Shield className="w-4 h-4" aria-hidden="true" />
                <span>{labels.updatePassword}</span>
              </>
            )}
          </button>
        </div>
      </form>
    </section>
  );
}
