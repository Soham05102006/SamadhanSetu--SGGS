"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Loader2,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Smartphone,
  User,
  UserPlus,
} from "lucide-react";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingNavbar } from "@/components/landing/LandingNavbar";
import { validatePasswordComplexity } from "@/lib/password-rules";
import type { LangCode } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";

const DEFAULT_TALUKAS = [
  "Nanded",
  "Ardhapur",
  "Mudkhed",
  "Bhokar",
  "Biloli",
  "Degloor",
  "Kandhar",
  "Loha",
  "Naigaon",
  "Hadgaon",
  "Kinwat",
  "Mahur",
  "Dharmabad",
  "Umri",
  "Himayatnagar",
  "Mukhed",
];

const PASSWORD_RULES = [
  "At least 8 characters",
  "At least one uppercase letter",
  "At least one lowercase letter",
  "At least one number",
  "At least one special character",
];

export default function CitizenSignupPage() {
  const router = useRouter();
  const [lang, setLang] = usePortalLang();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [mobile, setMobile] = useState("");
  const [taluka, setTaluka] = useState("Nanded");
  const [talukas, setTalukas] = useState<string[]>(DEFAULT_TALUKAS);
  const [preferredLanguage, setPreferredLanguage] = useState<LangCode>("en");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Double OTP verification states
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailOtpCode, setEmailOtpCode] = useState("");
  const [emailOtpSending, setEmailOtpSending] = useState(false);
  const [emailOtpVerifying, setEmailOtpVerifying] = useState(false);
  const [emailVerificationToken, setEmailVerificationToken] = useState<string | null>(null);
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);

  const [mobileOtpSent, setMobileOtpSent] = useState(false);
  const [mobileOtpCode, setMobileOtpCode] = useState("");
  const [mobileOtpSending, setMobileOtpSending] = useState(false);
  const [mobileOtpVerifying, setMobileOtpVerifying] = useState(false);
  const [mobileVerificationToken, setMobileVerificationToken] = useState<string | null>(null);
  const [mobileCooldown, setMobileCooldown] = useState(0);
  const [mobileDemoOtp, setMobileDemoOtp] = useState<string | null>(null);
  const [mobileNotice, setMobileNotice] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/meta")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.talukas) && data.talukas.length > 0) {
          setTalukas(data.talukas);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (emailCooldown <= 0) return;
    const t = setTimeout(() => setEmailCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [emailCooldown]);

  useEffect(() => {
    if (mobileCooldown <= 0) return;
    const t = setTimeout(() => setMobileCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [mobileCooldown]);

  const remainingIssues = validatePasswordComplexity(password);
  const remainingSet = new Set(remainingIssues);
  const bothVerified = Boolean(emailVerificationToken && mobileVerificationToken);

  async function handleSendOtp(channel: "EMAIL" | "MOBILE") {
    setError(null);
    if (channel === "EMAIL") {
      if (!email.trim()) {
        setError("Please enter your email address first.");
        return;
      }
      setEmailOtpSending(true);
      setEmailNotice(null);
      try {
        const res = await fetch("/api/auth/otp/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channel: "EMAIL", target: email.trim() }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error ?? "Unable to send Email OTP.");
          return;
        }
        setEmailOtpSent(true);
        setEmailVerificationToken(null);
        setEmailOtpCode("");
        setEmailCooldown(30);
        setEmailNotice(`6-digit verification OTP sent to ${data.target}. Check your inbox.`);
      } catch {
        setError("Network error while sending Email OTP.");
      } finally {
        setEmailOtpSending(false);
      }
    } else {
      if (!mobile.trim()) {
        setError("Please enter your 10-digit mobile number first.");
        return;
      }
      setMobileOtpSending(true);
      setMobileNotice(null);
      try {
        const res = await fetch("/api/auth/otp/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ channel: "MOBILE", target: mobile.trim() }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setError(data.error ?? "Unable to send Mobile OTP.");
          return;
        }
        setMobileOtpSent(true);
        setMobileVerificationToken(null);
        setMobileOtpCode("");
        setMobileCooldown(30);
        setMobileDemoOtp(data.demoOtp ?? null);
        setMobileNotice(
          data.deliveryMode === "TWILIO_SMS"
            ? `6-digit verification SMS sent to +91 ${data.target}. Check your messages.`
            : `6-digit Mobile OTP generated for +91 ${data.target} (Demo SMS mode).`
        );
      } catch {
        setError("Network error while sending Mobile OTP.");
      } finally {
        setMobileOtpSending(false);
      }
    }
  }

  async function handleVerifyOtp(channel: "EMAIL" | "MOBILE") {
    setError(null);
    if (channel === "EMAIL") {
      setEmailOtpVerifying(true);
      try {
        const res = await fetch("/api/auth/otp/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            channel: "EMAIL",
            target: email.trim(),
            code: emailOtpCode.trim(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.verificationToken) {
          setError(data.error ?? "Invalid Email OTP.");
          return;
        }
        setEmailVerificationToken(data.verificationToken);
        setEmailNotice(null);
      } catch {
        setError("Network error while verifying Email OTP.");
      } finally {
        setEmailOtpVerifying(false);
      }
    } else {
      setMobileOtpVerifying(true);
      try {
        const res = await fetch("/api/auth/otp/verify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            channel: "MOBILE",
            target: mobile.trim(),
            code: mobileOtpCode.trim(),
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || !data.verificationToken) {
          setError(data.error ?? "Invalid Mobile OTP.");
          return;
        }
        setMobileVerificationToken(data.verificationToken);
        setMobileDemoOtp(null);
        setMobileNotice(null);
      } catch {
        setError("Network error while verifying Mobile OTP.");
      } finally {
        setMobileOtpVerifying(false);
      }
    }
  }

  async function handleSignup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (fullName.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }
    if (!email.trim()) {
      setError("Please enter a valid email address.");
      return;
    }
    if (!mobile.trim()) {
      setError("Please enter your 10-digit mobile number.");
      return;
    }
    if (!emailVerificationToken) {
      setError("Please verify your Email OTP before creating your account.");
      return;
    }
    if (!mobileVerificationToken) {
      setError("Please verify your Mobile Number OTP before creating your account.");
      return;
    }
    if (remainingIssues.length > 0) {
      setError(`Password requirements not met: ${remainingIssues.join(", ")}.`);
      return;
    }
    if (password !== confirmPassword) {
      setError("Password and confirm password do not match.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/auth/signup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          mobile: mobile.trim(),
          emailVerificationToken,
          mobileVerificationToken,
          taluka,
          preferredLanguage,
          password,
          confirmPassword,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Unable to create citizen account.");
        return;
      }
      const rawNext =
        typeof window !== "undefined"
          ? new URLSearchParams(window.location.search).get("next")
          : null;
      const safeNext =
        rawNext && rawNext.startsWith("/citizen") && !rawNext.startsWith("//")
          ? rawNext
          : "/citizen/profile";
      router.push(safeNext);
      router.refresh();
    } catch {
      setError("Network error while creating your account. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-[#FDF8F3] to-[#FAEFE4] text-[#15110E] font-sans antialiased">
      <LandingNavbar activePath="signup" lang={lang} onChangeLang={setLang} />

      <main className="flex-1 flex flex-col items-center justify-center w-full px-4 sm:px-6 py-8 sm:py-10">
        <div className="w-full max-w-lg space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-xs text-[#15110E] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
              Double-Verified Citizen Registration
            </span>

            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFDFB] border border-[#E5D6C6] hover:border-[#C24A18] text-xs font-semibold text-[#2B2420] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Back to Login</span>
            </Link>
          </div>

          <section className="bg-[#FFFDFB] rounded-[20px] border border-[#E9DDD0] shadow-[0_10px_30px_rgba(120,80,40,0.08)] overflow-hidden">
            {/* Official Logo Banner */}
            <div className="bg-[#FFFDFB] px-5 pt-5 pb-3 flex justify-center border-b border-[#EFE5DA]">
              <Image
                src="/brand/samadhansetu-logo.png"
                alt="SamadhanSetu — Bridging Citizens & Government"
                width={200}
                height={139}
                className="h-20 w-auto object-contain"
                priority
              />
            </div>

            <div className="bg-[#1B1612] px-5 py-4 text-[#FDF8F3] flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#2B231D] border border-[#453A31] flex items-center justify-center shrink-0">
                <UserPlus className="w-5 h-5 text-[#E59866]" aria-hidden="true" />
              </div>
              <div>
                <h1 className="font-serif text-lg font-bold leading-tight text-[#FDF8F3]">
                  Create Citizen Account
                </h1>
                <p className="text-[11px] text-[#C8BDB2] mt-0.5">
                  Verify both Email OTP &amp; Mobile OTP for secure SamadhanSetu access
                </p>
              </div>
            </div>

            <form onSubmit={handleSignup} className="p-5 space-y-4">
              {error && (
                <div
                  role="alert"
                  className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              {/* Verification Status Strip */}
              <div className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                <span className="font-semibold text-[#15110E] flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
                  Double Security Check:
                </span>
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                      emailVerificationToken
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-[#F7ECDF] text-[#6B615A] border border-[#E8D7C3]"
                    }`}
                  >
                    {emailVerificationToken && <CheckCircle2 className="w-3 h-3" />}
                    Email OTP {emailVerificationToken ? "Verified" : "Pending"}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold ${
                      mobileVerificationToken
                        ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                        : "bg-[#F7ECDF] text-[#6B615A] border border-[#E8D7C3]"
                    }`}
                  >
                    {mobileVerificationToken && <CheckCircle2 className="w-3 h-3" />}
                    Mobile OTP {mobileVerificationToken ? "Verified" : "Pending"}
                  </span>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-name" className="block text-xs font-semibold text-[#15110E]">
                  Full Name <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                  <input
                    id="signup-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Rahul Deshmukh"
                    className="w-full h-11 pl-9 pr-3 rounded-[10px] border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                  />
                </div>
              </div>

              {/* Email + Email OTP Verification */}
              <div className="space-y-2 rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="signup-email" className="block text-xs font-semibold text-[#15110E]">
                    Email Address <span className="text-rose-600">*</span>
                  </label>
                  {emailVerificationToken && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Verified
                    </span>
                  )}
                </div>

                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Mail className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      id="signup-email"
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => {
                        setEmail(e.target.value);
                        setEmailVerificationToken(null);
                        setEmailOtpSent(false);
                        setEmailOtpCode("");
                        setEmailNotice(null);
                      }}
                      placeholder="you@example.com"
                      className="w-full h-10 pl-9 pr-3 rounded-[10px] border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={emailOtpSending || emailCooldown > 0 || Boolean(emailVerificationToken)}
                    onClick={() => handleSendOtp("EMAIL")}
                    className="h-10 px-3.5 rounded-[10px] bg-[#1B1612] hover:bg-[#2E251E] disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {emailOtpSending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>
                      {emailVerificationToken
                        ? "Verified"
                        : emailCooldown > 0
                          ? `Resend (${emailCooldown}s)`
                          : emailOtpSent
                            ? "Resend OTP"
                            : "Send OTP"}
                    </span>
                  </button>
                </div>

                {emailNotice && (
                  <p className="text-[11px] text-[#4A423B]">{emailNotice}</p>
                )}

                {emailOtpSent && !emailVerificationToken && (
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={emailOtpCode}
                      onChange={(e) => setEmailOtpCode(e.target.value.replace(/\D/g, ""))}
                      placeholder="Enter 6-digit Email OTP"
                      aria-label="Email OTP code"
                      className="flex-1 h-9 px-3 rounded-lg border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:outline-none text-xs font-mono tracking-widest"
                    />
                    <button
                      type="button"
                      disabled={emailOtpVerifying || emailOtpCode.length !== 6}
                      onClick={() => handleVerifyOtp("EMAIL")}
                      className="h-9 px-3.5 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {emailOtpVerifying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Verify Email</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Mobile + Mobile OTP Verification */}
              <div className="space-y-2 rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="signup-mobile" className="block text-xs font-semibold text-[#15110E]">
                    Mobile Number <span className="text-rose-600">*</span>
                  </label>
                  {mobileVerificationToken && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      Verified
                    </span>
                  )}
                </div>

                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <Phone className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      id="signup-mobile"
                      type="tel"
                      required
                      maxLength={14}
                      value={mobile}
                      onChange={(e) => {
                        setMobile(e.target.value);
                        setMobileVerificationToken(null);
                        setMobileOtpSent(false);
                        setMobileOtpCode("");
                        setMobileDemoOtp(null);
                        setMobileNotice(null);
                      }}
                      placeholder="10-digit mobile number"
                      className="w-full h-10 pl-9 pr-3 rounded-[10px] border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={mobileOtpSending || mobileCooldown > 0 || Boolean(mobileVerificationToken)}
                    onClick={() => handleSendOtp("MOBILE")}
                    className="h-10 px-3.5 rounded-[10px] bg-[#1B1612] hover:bg-[#2E251E] disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {mobileOtpSending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>
                      {mobileVerificationToken
                        ? "Verified"
                        : mobileCooldown > 0
                          ? `Resend (${mobileCooldown}s)`
                          : mobileOtpSent
                            ? "Resend OTP"
                            : "Send OTP"}
                    </span>
                  </button>
                </div>

                {mobileNotice && (
                  <p className="text-[11px] text-[#4A423B]">{mobileNotice}</p>
                )}

                {mobileDemoOtp && !mobileVerificationToken && (
                  <div className="rounded-lg bg-[#FCEEE5] border border-[#E5B89B] px-3 py-2 text-[11px] text-[#8F310C] flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <Smartphone className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      Demo SMS Preview OTP:
                    </span>
                    <strong className="font-mono text-xs tracking-widest">{mobileDemoOtp}</strong>
                  </div>
                )}

                {mobileOtpSent && !mobileVerificationToken && (
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={mobileOtpCode}
                      onChange={(e) => setMobileOtpCode(e.target.value.replace(/\D/g, ""))}
                      placeholder="Enter 6-digit Mobile OTP"
                      aria-label="Mobile OTP code"
                      className="flex-1 h-9 px-3 rounded-lg border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:outline-none text-xs font-mono tracking-widest"
                    />
                    <button
                      type="button"
                      disabled={mobileOtpVerifying || mobileOtpCode.length !== 6}
                      onClick={() => handleVerifyOtp("MOBILE")}
                      className="h-9 px-3.5 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {mobileOtpVerifying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>Verify Mobile</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="signup-taluka" className="block text-xs font-semibold text-[#15110E]">
                    Taluka (Nanded District)
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <select
                      id="signup-taluka"
                      value={taluka}
                      onChange={(e) => setTaluka(e.target.value)}
                      className="w-full h-11 pl-9 pr-3 rounded-[10px] border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                    >
                      {talukas.map((t) => (
                        <option key={t} value={t}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="signup-lang" className="block text-xs font-semibold text-[#15110E]">
                    Preferred Language
                  </label>
                  <div className="relative">
                    <Globe className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <select
                      id="signup-lang"
                      value={preferredLanguage}
                      onChange={(e) => setPreferredLanguage(e.target.value as LangCode)}
                      className="w-full h-11 pl-9 pr-3 rounded-[10px] border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                    >
                      <option value="en">English</option>
                      <option value="hi">हिंदी (Hindi)</option>
                      <option value="mr">मराठी (Marathi)</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="signup-password" className="block text-xs font-semibold text-[#15110E]">
                    Password <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      id="signup-password"
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Create password..."
                      className="w-full h-11 pl-9 pr-10 rounded-[10px] border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B615A] hover:text-[#15110E] cursor-pointer"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="signup-confirm" className="block text-xs font-semibold text-[#15110E]">
                    Confirm Password <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      id="signup-confirm"
                      type={showConfirm ? "text" : "password"}
                      required
                      autoComplete="new-password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password..."
                      className="w-full h-11 pl-9 pr-10 rounded-[10px] border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirm((v) => !v)}
                      aria-label={showConfirm ? "Hide confirm password" : "Show confirm password"}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#6B615A] hover:text-[#15110E] cursor-pointer"
                    >
                      {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] px-3.5 py-2.5">
                <div className="text-[11px] font-semibold text-[#15110E] mb-1.5">
                  Password Requirements
                </div>
                <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                  {PASSWORD_RULES.map((rule) => {
                    const met = password.length > 0 && !remainingSet.has(rule);
                    return (
                      <li
                        key={rule}
                        className={`text-[11px] flex items-center gap-1.5 ${
                          met ? "text-emerald-700 font-medium" : "text-[#6B615A]"
                        }`}
                      >
                        <CheckCircle2
                          className={`w-3.5 h-3.5 shrink-0 ${
                            met ? "text-emerald-600" : "text-[#D9CBB9]"
                          }`}
                          aria-hidden="true"
                        />
                        <span>{rule}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <button
                type="submit"
                disabled={submitting || !bothVerified}
                className="w-full h-11 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Creating Citizen Account...</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {bothVerified
                        ? "Create Citizen Account"
                        : "Verify Email & Mobile OTP to Continue"}
                    </span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </>
                )}
              </button>

              <div className="pt-2 border-t border-[#EFE5DA] text-center text-xs text-[#6B615A]">
                Already registered?{" "}
                <Link
                  href="/login"
                  className="font-semibold text-[#C24A18] hover:text-[#A63D12] hover:underline"
                >
                  Sign In →
                </Link>
              </div>
            </form>
          </section>
        </div>
      </main>

      <LandingFooter lang={lang} />
    </div>
  );
}
