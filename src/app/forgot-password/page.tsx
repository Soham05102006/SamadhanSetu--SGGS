"use client";

import React, { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Landmark,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
} from "lucide-react";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingNavbar } from "@/components/landing/LandingNavbar";
import { guardFormKeyDown } from "@/lib/keyboard";
import { validatePasswordComplexity } from "@/lib/password-rules";
import { usePortalLang } from "@/lib/use-portal-lang";

const PASSWORD_RULES = [
  "At least 8 characters",
  "At least one uppercase letter",
  "At least one lowercase letter",
  "At least one number",
  "At least one special character",
];

type ResetStep = "REQUEST" | "VERIFY" | "RESET" | "DONE";

export default function ForgotPasswordPage() {
  const [lang, setLang] = usePortalLang();
  const [step, setStep] = useState<ResetStep>("REQUEST");
  const [identifier, setIdentifier] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const prefill = new URLSearchParams(window.location.search).get("id");
    if (prefill) setIdentifier(prefill.trim());
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((c) => (c > 0 ? c - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const remainingIssues = useMemo(() => validatePasswordComplexity(newPassword), [newPassword]);
  const passwordsMatch = Boolean(newPassword) && newPassword === confirmPassword;

  async function handleSendOtp(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setError(null);
    setNotice(null);

    const clean = identifier.trim();
    if (!clean) {
      setError("Please enter your registered Email or User ID.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/auth/forgot-password/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: clean }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Unable to send password reset OTP.");
        return;
      }
      setCooldown(30);
      setNotice(
        data.message ??
          "A 6-digit password reset OTP has been sent to your registered email address."
      );
      setStep("VERIFY");
    } catch {
      setError("Network error while sending reset OTP. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const cleanCode = otpCode.trim();
    if (!/^\d{6}$/.test(cleanCode)) {
      setError("Please enter the 6-digit OTP code from your email.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/auth/forgot-password/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: identifier.trim(), code: cleanCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.resetToken) {
        setError(data.error ?? "Invalid or expired OTP.");
        return;
      }
      setResetToken(String(data.resetToken));
      setNotice("OTP verified. Please set your new password below.");
      setStep("RESET");
    } catch {
      setError("Network error while verifying OTP. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (remainingIssues.length > 0) {
      setError(`Password requirements not met: ${remainingIssues.join(", ")}.`);
      return;
    }
    if (!passwordsMatch) {
      setError("New password and confirm password do not match.");
      return;
    }

    setBusy(true);
    try {
      const res = await fetch("/api/auth/forgot-password/reset", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: identifier.trim(),
          resetToken,
          newPassword,
          confirmPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Unable to update password.");
        return;
      }
      setNotice(data.message ?? "Your password has been updated successfully.");
      setStep("DONE");
    } catch {
      setError("Network error while updating password. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-[#FDF8F3] to-[#FAEFE4] text-[#15110E] font-sans antialiased">
      <LandingNavbar activePath="login" lang={lang} onChangeLang={setLang} />

      <main className="flex-1 flex flex-col items-center justify-center w-full px-3.5 sm:px-6 py-8 sm:py-12">
        <div className="w-full max-w-md space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-xs text-[#15110E] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-[#C24A18] shrink-0" aria-hidden="true" />
              Account Recovery
            </span>

            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFDFB] border border-[#E5D6C6] hover:border-[#C24A18] text-xs font-semibold text-[#2B2420] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Back to Login</span>
            </Link>
          </div>

          <section className="bg-[#FFFDFB] rounded-[20px] border border-[#E9DDD0] shadow-[0_14px_38px_rgba(120,80,40,0.10)] overflow-hidden">
            <div className="px-5 sm:px-6 pt-5 pb-3 border-b border-[#EFE5DA] flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#C24A18]">
                  Password Reset
                </p>
                <h1 className="font-serif text-xl sm:text-2xl font-bold text-[#15110E] mt-0.5">
                  Forgot Password
                </h1>
                <p className="text-xs text-[#6B615A] mt-0.5">
                  Verify your registered email via 6-digit OTP to set a new password.
                </p>
              </div>
              <div className="w-10 h-10 rounded-xl bg-[#F7ECDF] border border-[#E8D7C3] flex items-center justify-center shrink-0">
                <Landmark className="w-5 h-5 text-[#C24A18]" aria-hidden="true" />
              </div>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              {/* Step Indicator */}
              <div className="grid grid-cols-3 gap-1.5 text-[11px] font-semibold text-center">
                {[
                  { id: "REQUEST", label: "1. Account" },
                  { id: "VERIFY", label: "2. Email OTP" },
                  { id: "RESET", label: "3. New Password" },
                ].map((s, idx) => {
                  const active =
                    step === s.id ||
                    (step === "DONE" && idx === 2) ||
                    (step === "VERIFY" && idx === 0) ||
                    (step === "RESET" && idx < 2);
                  return (
                    <div
                      key={s.id}
                      className={`py-1.5 px-2 rounded-lg border ${
                        active
                          ? "bg-[#FDF3EA] border-[#C24A18]/40 text-[#C24A18]"
                          : "bg-[#FAF5EF] border-[#E9DDD0] text-[#7A6F67]"
                      }`}
                    >
                      {s.label}
                    </div>
                  );
                })}
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {notice && (
                <div
                  role="status"
                  className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900 flex items-start gap-2"
                >
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" aria-hidden="true" />
                  <span>{notice}</span>
                </div>
              )}

              {step === "REQUEST" && (
                <form
                  onSubmit={handleSendOtp}
                  onKeyDown={(e) => guardFormKeyDown(e, busy)}
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="reset-identifier"
                      className="block text-[11px] font-bold uppercase tracking-wide text-[#4A423B]"
                    >
                      Registered Email or User ID
                    </label>
                    <div className="relative">
                      <Mail
                        className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="reset-identifier"
                        type="text"
                        autoComplete="username"
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder="Enter Email or User ID..."
                        className="w-full h-11 pl-9 pr-3 rounded-[10px] border border-[#E5D6C6] bg-[#FDFBF8] focus:bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                      />
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-11 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer shadow-[0_6px_16px_rgba(194,74,24,0.22)]"
                  >
                    {busy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Sending Reset OTP...</span>
                      </>
                    ) : (
                      <>
                        <Mail className="w-4 h-4" aria-hidden="true" />
                        <span>Send Reset OTP</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </form>
              )}

              {step === "VERIFY" && (
                <form
                  onSubmit={handleVerifyOtp}
                  onKeyDown={(e) => guardFormKeyDown(e, busy)}
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="reset-otp"
                      className="block text-[11px] font-bold uppercase tracking-wide text-[#4A423B]"
                    >
                      6-Digit Email OTP
                    </label>
                    <input
                      id="reset-otp"
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder="Enter 6-digit OTP"
                      className="w-full h-11 px-3.5 rounded-[10px] border border-[#E5D6C6] bg-[#FDFBF8] focus:bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-sm font-mono tracking-[0.3em] text-center"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-11 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer shadow-[0_6px_16px_rgba(194,74,24,0.22)]"
                  >
                    {busy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Verifying OTP...</span>
                      </>
                    ) : (
                      <>
                        <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                        <span>Verify OTP</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </>
                    )}
                  </button>

                  <div className="flex items-center justify-between text-xs text-[#6B615A] pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setError(null);
                        setNotice(null);
                        setOtpCode("");
                        setStep("REQUEST");
                      }}
                      className="font-semibold hover:text-[#15110E] cursor-pointer"
                    >
                      Change Email / User ID
                    </button>
                    <button
                      type="button"
                      disabled={busy || cooldown > 0}
                      onClick={() => void handleSendOtp()}
                      className="font-semibold text-[#C24A18] hover:underline disabled:opacity-50 cursor-pointer"
                    >
                      {cooldown > 0 ? `Resend OTP in ${cooldown}s` : "Resend OTP"}
                    </button>
                  </div>
                </form>
              )}

              {step === "RESET" && (
                <form
                  onSubmit={handleResetPassword}
                  onKeyDown={(e) => guardFormKeyDown(e, busy)}
                  className="space-y-4"
                >
                  <div className="space-y-1.5">
                    <label
                      htmlFor="reset-new-password"
                      className="block text-[11px] font-bold uppercase tracking-wide text-[#4A423B]"
                    >
                      New Password
                    </label>
                    <div className="relative">
                      <KeyRound
                        className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="reset-new-password"
                        type={showNew ? "text" : "password"}
                        autoComplete="new-password"
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Create strong password..."
                        className="w-full h-11 pl-9 pr-10 rounded-[10px] border border-[#E5D6C6] bg-[#FDFBF8] focus:bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNew((v) => !v)}
                        aria-label={showNew ? "Hide password" : "Show password"}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B615A] hover:text-[#15110E] cursor-pointer"
                      >
                        {showNew ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label
                      htmlFor="reset-confirm-password"
                      className="block text-[11px] font-bold uppercase tracking-wide text-[#4A423B]"
                    >
                      Confirm New Password
                    </label>
                    <div className="relative">
                      <Lock
                        className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="reset-confirm-password"
                        type={showConfirm ? "text" : "password"}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Re-enter new password..."
                        className="w-full h-11 pl-9 pr-10 rounded-[10px] border border-[#E5D6C6] bg-[#FDFBF8] focus:bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirm((v) => !v)}
                        aria-label={showConfirm ? "Hide password" : "Show password"}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B615A] hover:text-[#15110E] cursor-pointer"
                      >
                        {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] p-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                    {PASSWORD_RULES.map((rule) => {
                      const passed = Boolean(newPassword) && !remainingIssues.includes(rule);
                      return (
                        <div
                          key={rule}
                          className={`flex items-center gap-1.5 ${
                            passed ? "text-emerald-700 font-semibold" : "text-[#6B615A]"
                          }`}
                        >
                          <CheckCircle2
                            className={`w-3.5 h-3.5 shrink-0 ${passed ? "text-emerald-600" : "text-[#C9B8A8]"}`}
                            aria-hidden="true"
                          />
                          <span>{rule}</span>
                        </div>
                      );
                    })}
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full h-11 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer shadow-[0_6px_16px_rgba(194,74,24,0.22)]"
                  >
                    {busy ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Updating Password...</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-4 h-4" aria-hidden="true" />
                        <span>Reset Password</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </form>
              )}

              {step === "DONE" && (
                <div className="space-y-4 pt-1 text-center">
                  <div className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] p-4 space-y-2">
                    <Image
                      src="/brand/samadhansetu-mark.png"
                      alt="SamadhanSetu"
                      width={48}
                      height={32}
                      className="h-8 w-auto mx-auto object-contain"
                    />
                    <p className="text-sm font-bold text-[#15110E]">Password Updated</p>
                    <p className="text-xs text-[#6B615A]">
                      All prior active sessions have been signed out for your security.
                    </p>
                  </div>
                  <Link
                    href="/login"
                    className="w-full h-11 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition shadow-[0_6px_16px_rgba(194,74,24,0.22)]"
                  >
                    <span>Return to Sign In</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </Link>
                </div>
              )}
            </div>
          </section>
        </div>
      </main>

      <LandingFooter lang={lang} />
    </div>
  );
}
