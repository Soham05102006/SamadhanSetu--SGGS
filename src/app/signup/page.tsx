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
  User,
  UserPlus,
} from "lucide-react";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingNavbar } from "@/components/landing/LandingNavbar";
import { guardFormKeyDown } from "@/lib/keyboard";
import { validatePasswordComplexity } from "@/lib/password-rules";
import { toLocalizedDigits, type LangCode } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";

const DEFAULT_TALUKAS = [
  "Ardhapur",
  "Bhokar",
  "Biloli",
  "Degloor",
  "Dharmabad",
  "Hadgaon",
  "Himayatnagar",
  "Kandhar",
  "Kinwat",
  "Loha",
  "Mahur",
  "Mudkhed",
  "Mukhed",
  "Naigaon",
  "Nanded",
  "Umri",
];

const PASSWORD_RULES = [
  "At least 8 characters",
  "At least one uppercase letter",
  "At least one lowercase letter",
  "At least one number",
  "At least one special character",
];

const SIGNUP_COPY: Record<
  LangCode,
  {
    badge: string;
    backToLogin: string;
    title: string;
    subtitle: string;
    fullName: string;
    fullNamePh: string;
    emailLabel: string;
    verified: string;
    sendOtp: string;
    resendOtp: string;
    otpPlaceholder: string;
    verifyEmail: string;
    mobileLabel: string;
    mobilePh: string;
    talukaLabel: string;
    prefLangLabel: string;
    passwordLabel: string;
    passwordPh: string;
    confirmLabel: string;
    confirmPh: string;
    passwordReqsTitle: string;
    creatingBtn: string;
    createBtn: string;
    verifyOtpToContinue: string;
    alreadyRegistered: string;
    signInLink: string;
    ruleLabels: Record<string, string>;
  }
> = {
  en: {
    badge: "Email-Verified Citizen Registration",
    backToLogin: "Back to Login",
    title: "Create Citizen Account",
    subtitle: "Verify your Email OTP to register on Nanded District SamadhanSetu",
    fullName: "Full Name",
    fullNamePh: "e.g., Rahul Deshmukh",
    emailLabel: "Email Address",
    verified: "Verified",
    sendOtp: "Send OTP",
    resendOtp: "Resend OTP",
    otpPlaceholder: "Enter 6-digit Email OTP",
    verifyEmail: "Verify Email",
    mobileLabel: "Mobile Number",
    mobilePh: "10-digit number (optional)",
    talukaLabel: "Taluka (Nanded District)",
    prefLangLabel: "Preferred Language",
    passwordLabel: "Password",
    passwordPh: "Create password...",
    confirmLabel: "Confirm Password",
    confirmPh: "Re-enter password...",
    passwordReqsTitle: "Password Requirements",
    creatingBtn: "Creating Citizen Account...",
    createBtn: "Create Citizen Account",
    verifyOtpToContinue: "Verify Email OTP to Continue",
    alreadyRegistered: "Already registered?",
    signInLink: "Sign In →",
    ruleLabels: {
      "At least 8 characters": "At least 8 characters",
      "At least one uppercase letter": "At least one uppercase letter",
      "At least one lowercase letter": "At least one lowercase letter",
      "At least one number": "At least one number",
      "At least one special character": "At least one special character",
    },
  },
  hi: {
    badge: "ईमेल-सत्यापित नागरिक पंजीकरण",
    backToLogin: "लॉगिन पर वापस",
    title: "नागरिक खाता बनाएँ",
    subtitle: "नांदेड़ जिला समाधानसेतु पर पंजीकरण के लिए अपना ईमेल OTP सत्यापित करें",
    fullName: "पूरा नाम",
    fullNamePh: "उदा., राहुल देशमुख",
    emailLabel: "ईमेल पता",
    verified: "सत्यापित",
    sendOtp: "OTP भेजें",
    resendOtp: "OTP पुनः भेजें",
    otpPlaceholder: "6 अंकों का ईमेल OTP दर्ज करें",
    verifyEmail: "ईमेल सत्यापित करें",
    mobileLabel: "मोबाइल नंबर",
    mobilePh: "10 अंकों का नंबर (वैकल्पिक)",
    talukaLabel: "तालुका (नांदेड़ जिला)",
    prefLangLabel: "पसंदीदा भाषा",
    passwordLabel: "पासवर्ड",
    passwordPh: "पासवर्ड बनाएँ...",
    confirmLabel: "पासवर्ड की पुष्टि करें",
    confirmPh: "पासवर्ड पुनः दर्ज करें...",
    passwordReqsTitle: "पासवर्ड आवश्यकताएँ",
    creatingBtn: "नागरिक खाता बन रहा है...",
    createBtn: "नागरिक खाता बनाएँ",
    verifyOtpToContinue: "जारी रखने के लिए ईमेल OTP सत्यापित करें",
    alreadyRegistered: "पहले से पंजीकृत हैं?",
    signInLink: "साइन इन करें →",
    ruleLabels: {
      "At least 8 characters": "कम से कम 8 अक्षर",
      "At least one uppercase letter": "कम से कम एक बड़ा अक्षर (A-Z)",
      "At least one lowercase letter": "कम से कम एक छोटा अक्षर (a-z)",
      "At least one number": "कम से कम एक अंक (0-9)",
      "At least one special character": "कम से कम एक विशेष चिह्न (@#$...)",
    },
  },
  mr: {
    badge: "ईमेल-पडताळणीकृत नागरिक नोंदणी",
    backToLogin: "लॉगिनवर परत जा",
    title: "नागरिक खाते तयार करा",
    subtitle: "नांदेड जिल्हा समाधानसेतूवर नोंदणी करण्यासाठी तुमचा ईमेल OTP पडताळा",
    fullName: "पूर्ण नाव",
    fullNamePh: "उदा., राहुल देशमुख",
    emailLabel: "ईमेल पत्ता",
    verified: "पडताळलेले",
    sendOtp: "OTP पाठवा",
    resendOtp: "OTP पुन्हा पाठवा",
    otpPlaceholder: "६ अंकी ईमेल OTP प्रविष्ट करा",
    verifyEmail: "ईमेल पडताळा",
    mobileLabel: "मोबाईल क्रमांक",
    mobilePh: "१० अंकी क्रमांक (ऐच्छिक)",
    talukaLabel: "तालुका (नांदेड जिल्हा)",
    prefLangLabel: "पसंतीची भाषा",
    passwordLabel: "पासवर्ड",
    passwordPh: "पासवर्ड तयार करा...",
    confirmLabel: "पासवर्डची पुष्टी करा",
    confirmPh: "पासवर्ड पुन्हा प्रविष्ट करा...",
    passwordReqsTitle: "पासवर्ड आवश्यकता",
    creatingBtn: "नागरिक खाते तयार होत आहे...",
    createBtn: "नागरिक खाते तयार करा",
    verifyOtpToContinue: "पुढे जाण्यासाठी ईमेल OTP पडताळा",
    alreadyRegistered: "आधीच नोंदणी झाली आहे?",
    signInLink: "साइन इन करा →",
    ruleLabels: {
      "At least 8 characters": "किमान ८ अक्षरे",
      "At least one uppercase letter": "किमान एक मोठे अक्षर (A-Z)",
      "At least one lowercase letter": "किमान एक छोटे अक्षर (a-z)",
      "At least one number": "किमान एक अंक (०-९)",
      "At least one special character": "किमान एक विशेष चिन्ह (@#$...)",
    },
  },
};

export default function CitizenSignupPage() {
  const router = useRouter();
  const [lang, setLang] = usePortalLang();
  const t = SIGNUP_COPY[lang];
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [mobile, setMobile] = useState("");
  const [taluka, setTaluka] = useState("Nanded");
  const [talukas, setTalukas] = useState<string[]>(DEFAULT_TALUKAS);
  const [preferredLanguage, setPreferredLanguage] = useState<LangCode>("mr");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Email OTP verification state
  const [emailOtpSent, setEmailOtpSent] = useState(false);
  const [emailOtpCode, setEmailOtpCode] = useState("");
  const [emailOtpSending, setEmailOtpSending] = useState(false);
  const [emailOtpVerifying, setEmailOtpVerifying] = useState(false);
  const [emailVerificationToken, setEmailVerificationToken] = useState<string | null>(null);
  const [emailCooldown, setEmailCooldown] = useState(0);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [mobileError, setMobileError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/meta")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (Array.isArray(data?.talukas) && data.talukas.length > 0) {
          setTalukas([...data.talukas].sort((a: string, b: string) => a.localeCompare(b)));
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const trimmed = mobile.trim();
    if (!trimmed) {
      setMobileError(null);
      return;
    }
    const digits = trimmed.replace(/\D/g, "");
    if (digits.length < 10) {
      setMobileError(null);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/auth/check-mobile?mobile=${encodeURIComponent(trimmed)}`,
          { signal: controller.signal }
        );
        if (!res.ok) return;
        const data = (await res.json()) as { valid?: boolean; available?: boolean; message?: string };
        if (data.valid && !data.available) {
          setMobileError(data.message || "This mobile number is already registered.");
        } else if (!data.valid) {
          setMobileError(data.message || "Enter a valid 10-digit Indian mobile number.");
        } else {
          setMobileError(null);
        }
      } catch {
        // Ignore aborted or transient checks
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [mobile]);

  useEffect(() => {
    if (emailCooldown <= 0) return;
    const t = setTimeout(() => setEmailCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearTimeout(t);
  }, [emailCooldown]);

  const remainingIssues = validatePasswordComplexity(password);
  const remainingSet = new Set(remainingIssues);
  const emailVerified = Boolean(emailVerificationToken);

  async function handleSendEmailOtp() {
    setError(null);
    setEmailError(null);
    if (!email.trim()) {
      setEmailError("Please enter your email address first.");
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
        setEmailError(data.error ?? "Unable to send Email OTP.");
        return;
      }
      setEmailOtpSent(true);
      setEmailVerificationToken(null);
      setEmailOtpCode("");
      setEmailCooldown(30);
      setEmailNotice(`6-digit verification OTP sent to ${data.target}. Check your inbox.`);
    } catch {
      setEmailError("Network error while sending Email OTP.");
    } finally {
      setEmailOtpSending(false);
    }
  }

  async function handleVerifyEmailOtp() {
    setError(null);
    setEmailError(null);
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
        setEmailError(data.error ?? "Invalid Email OTP.");
        return;
      }
      setEmailVerificationToken(data.verificationToken);
      setEmailNotice(null);
    } catch {
      setEmailError("Network error while verifying Email OTP.");
    } finally {
      setEmailOtpVerifying(false);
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
    if (!emailVerificationToken) {
      setError("Please verify your Email OTP before creating your account.");
      return;
    }
    if (mobileError) {
      setError(mobileError);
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
          : "/";
      router.replace(safeNext);
    } catch {
      setError("Network error while creating your account. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-[#FDF8F3] to-[#FAEFE4] text-[#15110E] font-sans antialiased">
      <LandingNavbar activePath="signup" lang={lang} onChangeLang={setLang} />

      <main className="flex-1 flex flex-col items-center justify-center w-full px-3.5 sm:px-6 py-6 sm:py-10">
        <div className="w-full max-w-lg space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-xs text-[#15110E] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-[#C24A18] shrink-0" aria-hidden="true" />
              {t.badge}
            </span>

            <Link
              href="/login"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFDFB] border border-[#E5D6C6] hover:border-[#C24A18] text-xs font-semibold text-[#2B2420] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t.backToLogin}</span>
            </Link>
          </div>

          <section className="bg-[#FFFDFB] rounded-[16px] sm:rounded-[20px] border border-[#E9DDD0] shadow-[0_10px_30px_rgba(120,80,40,0.08)] overflow-hidden">
            {/* Official Logo Banner */}
            <div className="bg-[#FFFDFB] px-4 sm:px-5 pt-4 sm:pt-5 pb-3 flex justify-center border-b border-[#EFE5DA]">
              <Image
                src="/brand/samadhansetu-logo.png"
                alt="SamadhanSetu — Bridging Citizens & Government"
                width={200}
                height={139}
                className="h-16 sm:h-20 w-auto object-contain"
                priority
              />
            </div>

            <div className="bg-[#1B1612] px-4 sm:px-5 py-3.5 sm:py-4 text-[#FDF8F3] flex items-center gap-3">
              <div className="w-10 h-10 rounded-lg bg-[#2B231D] border border-[#453A31] flex items-center justify-center shrink-0">
                <UserPlus className="w-5 h-5 text-[#E59866]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h1 className="font-serif text-base sm:text-lg font-bold leading-tight text-[#FDF8F3]">
                  {t.title}
                </h1>
                <p className="text-[11px] text-[#C8BDB2] mt-0.5">
                  {t.subtitle}
                </p>
              </div>
            </div>

            <form
              onSubmit={handleSignup}
              onKeyDown={(e) => guardFormKeyDown(e, submitting)}
              className="p-4 sm:p-5 space-y-4"
            >
              {error && (
                <div
                  role="alert"
                  className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" aria-hidden="true" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="signup-name" className="block text-xs font-semibold text-[#15110E]">
                  {t.fullName} <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                  <input
                    id="signup-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder={t.fullNamePh}
                    className="w-full h-11 pl-9 pr-3 rounded-[10px] border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                  />
                </div>
              </div>

              {/* Email + Email OTP Verification */}
              <div className="space-y-2 rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="signup-email" className="block text-xs font-semibold text-[#15110E]">
                    {t.emailLabel} <span className="text-rose-600">*</span>
                  </label>
                  {emailVerified && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700">
                      <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                      {t.verified}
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
                        setEmailError(null);
                      }}
                      placeholder="you@example.com"
                      className="w-full h-10 pl-9 pr-3 rounded-[10px] border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={emailOtpSending || emailCooldown > 0 || emailVerified}
                    onClick={handleSendEmailOtp}
                    className="h-10 px-3.5 rounded-[10px] bg-[#1B1612] hover:bg-[#2E251E] disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {emailOtpSending && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>
                      {emailVerified
                        ? t.verified
                        : emailCooldown > 0
                          ? `${t.resendOtp} (${toLocalizedDigits(emailCooldown, lang)}s)`
                          : emailOtpSent
                            ? t.resendOtp
                            : t.sendOtp}
                    </span>
                  </button>
                </div>

                {emailError && (
                  <p role="alert" className="text-[11px] font-medium text-rose-700">{emailError}</p>
                )}

                {emailNotice && (
                  <p className="text-[11px] text-[#4A423B]">{emailNotice}</p>
                )}

                {emailOtpSent && !emailVerified && (
                  <div className="flex gap-2 pt-1">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      value={emailOtpCode}
                      onChange={(e) => setEmailOtpCode(e.target.value.replace(/\D/g, ""))}
                      placeholder={t.otpPlaceholder}
                      aria-label="Email OTP code"
                      className="flex-1 h-9 px-3 rounded-lg border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:outline-none text-xs font-mono tracking-widest"
                    />
                    <button
                      type="button"
                      disabled={emailOtpVerifying || emailOtpCode.length !== 6}
                      onClick={handleVerifyEmailOtp}
                      className="h-9 px-3.5 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {emailOtpVerifying && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{t.verifyEmail}</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="signup-mobile" className="block text-xs font-semibold text-[#15110E]">
                    {t.mobileLabel}
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      id="signup-mobile"
                      type="tel"
                      value={mobile}
                      onChange={(e) => {
                        setMobile(e.target.value);
                        setMobileError(null);
                      }}
                      placeholder={t.mobilePh}
                      className={`w-full h-11 pl-9 pr-3 rounded-[10px] border bg-white focus:ring-2 focus:outline-none text-xs sm:text-sm ${
                        mobileError
                          ? "border-rose-400 focus:border-rose-500 focus:ring-rose-200"
                          : "border-[#E5D6C6] focus:border-[#C24A18] focus:ring-[#C24A18]/15"
                      }`}
                    />
                  </div>
                  {mobileError && (
                    <p role="alert" className="text-[11px] font-medium text-rose-700">
                      {mobileError}
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="signup-taluka" className="block text-xs font-semibold text-[#15110E]">
                    {t.talukaLabel}
                  </label>
                  <div className="relative">
                    <MapPin className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <select
                      id="signup-taluka"
                      value={taluka}
                      onChange={(e) => setTaluka(e.target.value)}
                      className="w-full h-11 pl-9 pr-3 py-0 leading-[42px] rounded-[10px] border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm cursor-pointer"
                    >
                      {talukas.map((tk) => (
                        <option key={tk} value={tk}>
                          {tk}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="signup-lang" className="block text-xs font-semibold text-[#15110E]">
                  {t.prefLangLabel}
                </label>
                <div className="relative">
                  <Globe className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                  <select
                    id="signup-lang"
                    value={preferredLanguage}
                    onChange={(e) => setPreferredLanguage(e.target.value as LangCode)}
                    className="w-full h-11 pl-9 pr-3 py-0 leading-[42px] rounded-[10px] border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm cursor-pointer"
                  >
                    <option value="en">English</option>
                    <option value="hi">हिंदी (Hindi)</option>
                    <option value="mr">मराठी (Marathi)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="signup-password" className="block text-xs font-semibold text-[#15110E]">
                    {t.passwordLabel} <span className="text-rose-600">*</span>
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
                      placeholder={t.passwordPh}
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
                    {t.confirmLabel} <span className="text-rose-600">*</span>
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
                      placeholder={t.confirmPh}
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
                  {t.passwordReqsTitle}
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
                        <span>{t.ruleLabels[rule] ?? rule}</span>
                      </li>
                    );
                  })}
                </ul>
              </div>

              <button
                type="submit"
                disabled={submitting || !emailVerified}
                className="w-full h-11 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>{t.creatingBtn}</span>
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" aria-hidden="true" />
                    <span>
                      {emailVerified ? t.createBtn : t.verifyOtpToContinue}
                    </span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </>
                )}
              </button>

              <div className="pt-2 border-t border-[#EFE5DA] text-center text-xs text-[#6B615A]">
                {t.alreadyRegistered}{" "}
                <Link
                  href="/login"
                  className="font-semibold text-[#C24A18] hover:text-[#A63D12] hover:underline"
                >
                  {t.signInLink}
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
