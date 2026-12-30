"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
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
import { MagneticButton } from "@/components/ui/MagneticButton";
import { LandingNavbar } from "@/components/landing/LandingNavbar";
import { guardFormKeyDown } from "@/lib/keyboard";
import { usePortalLang } from "@/lib/use-portal-lang";
import type { LangCode } from "@/lib/i18n";
import type { UserRole } from "@/lib/types";

const LOGIN_COPY: Record<
  LangCode,
  {
    backToHome: string;
    accessBadge: string;
    heroStart: string;
    heroHighlight: string;
    heroEnd: string;
    heroSubtitle: string;
    alertTitle: string;
    alertDesc: string;
    feedbackTitle: string;
    feedbackDesc: string;
    cardEyebrow: string;
    cardTitle: string;
    cardSubtitle: string;
    emailLabel: string;
    emailPlaceholder: string;
    passwordLabel: string;
    passwordPlaceholder: string;
    forgotPassword: string;
    signInBtn: string;
    signingIn: string;
    firstTime: string;
    submitWithoutAccount: string;
    createAccount: string;
    missingCredsError: string;
    invalidCredsError: string;
    networkError: string;
  }
> = {
  en: {
    backToHome: "Back to Home",
    accessBadge: "Citizen & Officer Access • Nanded District",
    heroStart: "Manage All Your ",
    heroHighlight: "Grievances",
    heroEnd: " in One Place.",
    heroSubtitle:
      "Sign in with your Email or User ID to view past submissions, respond to officer clarifications, and download resolution receipts.",
    alertTitle: "Real-Time Email & Web Alerts",
    alertDesc: "Instant updates at every departmental handoff and status change.",
    feedbackTitle: "Feedback & Reopen Rights",
    feedbackDesc: "Verify work quality with evidence before final grievance closure.",
    cardEyebrow: "Portal Sign In",
    cardTitle: "Welcome Back",
    cardSubtitle: "Enter your registered Email or User ID and password.",
    emailLabel: "Email or User ID",
    emailPlaceholder: "Enter Email or User ID...",
    passwordLabel: "Password",
    passwordPlaceholder: "Enter password...",
    forgotPassword: "Forgot password?",
    signInBtn: "Sign In to Portal",
    signingIn: "Signing in...",
    firstTime: "First time filing?",
    submitWithoutAccount: "Submit without account →",
    createAccount: "Create Account →",
    missingCredsError: "Please enter both Email / User ID and Password.",
    invalidCredsError: "Invalid credentials.",
    networkError: "Network error while signing in. Please try again.",
  },
  hi: {
    backToHome: "मुख्य पृष्ठ पर वापस",
    accessBadge: "नागरिक एवं अधिकारी प्रवेश • नांदेड़ जिला",
    heroStart: "अपनी सभी ",
    heroHighlight: "शिकायतें",
    heroEnd: " एक ही स्थान पर प्रबंधित करें।",
    heroSubtitle:
      "पिछली शिकायतें देखने, अधिकारी के प्रश्नों का उत्तर देने और समाधान रसीद डाउनलोड करने के लिए ईमेल या यूज़र आईडी से साइन इन करें।",
    alertTitle: "रीयल-टाइम ईमेल और वेब अलर्ट",
    alertDesc: "हर विभागीय चरण और स्थिति बदलाव पर तुरंत सूचना।",
    feedbackTitle: "फ़ीडबैक और पुनः खोलने का अधिकार",
    feedbackDesc: "अंतिम समाधान से पहले प्रमाण के साथ कार्य की गुणवत्ता जाँचें।",
    cardEyebrow: "पोर्टल साइन इन",
    cardTitle: "पुनः स्वागत है",
    cardSubtitle: "अपना पंजीकृत ईमेल या यूज़र आईडी और पासवर्ड दर्ज करें।",
    emailLabel: "ईमेल या यूज़र आईडी",
    emailPlaceholder: "ईमेल या यूज़र आईडी दर्ज करें...",
    passwordLabel: "पासवर्ड",
    passwordPlaceholder: "पासवर्ड दर्ज करें...",
    forgotPassword: "पासवर्ड भूल गए?",
    signInBtn: "पोर्टल में साइन इन करें",
    signingIn: "साइन इन हो रहा है...",
    firstTime: "पहली बार शिकायत दर्ज कर रहे हैं?",
    submitWithoutAccount: "बिना खाते के दर्ज करें →",
    createAccount: "खाता बनाएँ →",
    missingCredsError: "कृपया ईमेल / यूज़र आईडी और पासवर्ड दोनों दर्ज करें।",
    invalidCredsError: "अमान्य लॉगिन विवरण।",
    networkError: "साइन इन करते समय नेटवर्क त्रुटि। कृपया पुनः प्रयास करें।",
  },
  mr: {
    backToHome: "मुख्यपृष्ठावर परत जा",
    accessBadge: "नागरिक आणि अधिकारी प्रवेश • नांदेड जिल्हा",
    heroStart: "तुमच्या सर्व ",
    heroHighlight: "तक्रारी",
    heroEnd: " एकाच ठिकाणी व्यवस्थापित करा.",
    heroSubtitle:
      "मागील तक्रारी पाहण्यासाठी, अधिकाऱ्यांच्या स्पष्टीकरणाला उत्तर देण्यासाठी आणि निवारण पावती डाउनलोड करण्यासाठी ईमेल किंवा युजर आयडीने साइन इन करा.",
    alertTitle: "रिअल-टाइम ईमेल आणि वेब अलर्ट",
    alertDesc: "प्रत्येक विभागीय टप्प्यावर आणि स्थिती बदलावर त्वरित अद्यतने.",
    feedbackTitle: "अभिप्राय आणि पुन्हा उघडण्याचा अधिकार",
    feedbackDesc: "तक्रार अंतिम बंद करण्यापूर्वी पुराव्यासह कामाची गुणवत्ता तपासा.",
    cardEyebrow: "पोर्टल साइन इन",
    cardTitle: "पुन्हा स्वागत आहे",
    cardSubtitle: "तुमचा नोंदणीकृत ईमेल किंवा युजर आयडी आणि पासवर्ड प्रविष्ट करा.",
    emailLabel: "ईमेल किंवा युजर आयडी",
    emailPlaceholder: "ईमेल किंवा युजर आयडी प्रविष्ट करा...",
    passwordLabel: "पासवर्ड",
    passwordPlaceholder: "पासवर्ड प्रविष्ट करा...",
    forgotPassword: "पासवर्ड विसरलात?",
    signInBtn: "पोर्टलवर साइन इन करा",
    signingIn: "साइन इन होत आहे...",
    firstTime: "प्रथमच तक्रार नोंदवत आहात?",
    submitWithoutAccount: "खात्याशिवाय तक्रार नोंदवा →",
    createAccount: "नवीन खाते तयार करा →",
    missingCredsError: "कृपया ईमेल / युजर आयडी आणि पासवर्ड दोन्ही प्रविष्ट करा.",
    invalidCredsError: "अवैध लॉगिन तपशील.",
    networkError: "साइन इन करताना नेटवर्क त्रुटी आली. कृपया पुन्हा प्रयत्न करा.",
  },
};

export default function LoginPage() {
  const [lang, setLang] = usePortalLang();
  const t = LOGIN_COPY[lang];
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function redirectAfterLogin(role: UserRole, mustChangePassword?: boolean) {
    if (mustChangePassword) {
      window.location.assign("/change-password");
      return;
    }
    const rawNext =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("next")
        : null;
    const safeNext =
      rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : null;

    if (role === "CITIZEN") {
      window.location.assign(safeNext && safeNext.startsWith("/citizen") ? safeNext : "/");
    } else if (role === "ADMIN") {
      window.location.assign("/admin");
    } else if (role === "DEPT_STAFF") {
      window.location.assign("/field-staff");
    } else {
      window.location.assign("/staff");
    }
  }

  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const cleanedIdentifier = email.replace(/[\u200B-\u200D\uFEFF]/g, "").trim();
    if (!cleanedIdentifier || !password) {
      setError(t.missingCredsError);
      return;
    }

    setSubmitting(true);
    let redirected = false;
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify({
          email: cleanedIdentifier,
          password,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? t.invalidCredsError);
        return;
      }
      redirected = true;
      redirectAfterLogin(
        (data.session?.role as UserRole) ?? "CITIZEN",
        Boolean(data.session?.mustChangePassword)
      );
    } catch {
      setError(t.networkError);
    } finally {
      if (!redirected) {
        setSubmitting(false);
      }
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-[#FDF8F3] to-[#FAEFE4] text-[#15110E] font-sans antialiased overflow-x-hidden">
      <LandingNavbar activePath="login" lang={lang} onChangeLang={setLang} />

      <main className="flex-1 flex items-center justify-center w-full max-w-6xl mx-auto px-3.5 sm:px-6 py-6 sm:py-12">
        <div className="w-full space-y-5">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFDFB] border border-[#E5D6C6] hover:border-[#C24A18] text-xs font-semibold text-[#2B2420] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{t.backToHome}</span>
            </Link>
          </div>
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Left Hero & Trust Column */}
            <div className="lg:col-span-7 space-y-5 min-w-0">
              <div>
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-[11px] font-semibold tracking-wide uppercase text-[#6B4A35]">
                  <span className="w-2 h-2 rounded-full bg-[#C24A18]" aria-hidden="true" />
                  {t.accessBadge}
                </span>
              </div>

            <div className="space-y-3">
              <h1 className="font-serif text-3xl sm:text-4xl lg:text-[42px] font-bold leading-[1.12] tracking-tight text-[#15110E]">
                {t.heroStart}
                <span className="text-[#C24A18]">{t.heroHighlight}</span>
                {t.heroEnd}
              </h1>
              <p className="text-sm sm:text-base text-[#5D534A] max-w-xl leading-relaxed">
                {t.heroSubtitle}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="rounded-xl bg-[#FFFDFB] border border-[#E9DDD0] p-4 shadow-[0_4px_14px_rgba(120,80,40,0.04)]">
                <p className="text-xs sm:text-sm font-bold text-[#15110E]">
                  {t.alertTitle}
                </p>
                <p className="text-xs text-[#6B615A] mt-1 leading-relaxed">
                  {t.alertDesc}
                </p>
              </div>
              <div className="rounded-xl bg-[#FFFDFB] border border-[#E9DDD0] p-4 shadow-[0_4px_14px_rgba(120,80,40,0.04)]">
                <p className="text-xs sm:text-sm font-bold text-[#15110E]">
                  {t.feedbackTitle}
                </p>
                <p className="text-xs text-[#6B615A] mt-1 leading-relaxed">
                  {t.feedbackDesc}
                </p>
              </div>
            </div>

            <div className="rounded-2xl bg-[#FFFDFB] border border-[#E9DDD0] p-2.5 shadow-[0_8px_24px_rgba(120,80,40,0.06)] overflow-hidden">
              <Image
                src="/images/landing/nanded-skyline.jpg"
                alt="SamadhanSetu — Bridging Citizens and Governance"
                width={900}
                height={220}
                className="w-full h-32 sm:h-36 object-cover object-bottom rounded-xl"
              />
            </div>
          </div>

          {/* Right Sign In Card */}
          <div className="lg:col-span-5 min-w-0">
            <section className="bg-[#FFFDFB] rounded-[20px] border border-[#E9DDD0] shadow-[0_14px_38px_rgba(120,80,40,0.10)] overflow-hidden">
              <div className="px-5 sm:px-6 pt-5 pb-3 border-b border-[#EFE5DA] flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#C24A18]">
                    {t.cardEyebrow}
                  </p>
                  <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#15110E] mt-0.5">
                    {t.cardTitle}
                  </h2>
                  <p className="text-xs text-[#6B615A] mt-0.5">
                    {t.cardSubtitle}
                  </p>
                </div>
                <div className="w-10 h-10 rounded-xl bg-[#F7ECDF] border border-[#E8D7C3] flex items-center justify-center shrink-0">
                  <Landmark className="w-5 h-5 text-[#C24A18]" aria-hidden="true" />
                </div>
              </div>

              <form
                onSubmit={handlePasswordLogin}
                onKeyDown={(e) => guardFormKeyDown(e, submitting)}
                className="p-5 sm:p-6 space-y-4"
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
                  <label htmlFor="login-email" className="block text-[11px] font-bold uppercase tracking-wide text-[#4A423B]">
                    {t.emailLabel}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      id="login-email"
                      type="text"
                      autoComplete="username"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder={t.emailPlaceholder}
                      className="w-full h-11 pl-9 pr-3 rounded-[10px] border border-[#E5D6C6] bg-[#FDFBF8] focus:bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="login-password" className="block text-[11px] font-bold uppercase tracking-wide text-[#4A423B]">
                    {t.passwordLabel}
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder={t.passwordPlaceholder}
                      className="w-full h-11 pl-9 pr-10 rounded-[10px] border border-[#E5D6C6] bg-[#FDFBF8] focus:bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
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
                  <div className="flex justify-end pt-0.5">
                    <Link
                      href={
                        email.trim()
                          ? `/forgot-password?id=${encodeURIComponent(email.trim())}`
                          : "/forgot-password"
                      }
                      className="text-xs font-semibold text-[#C24A18] hover:text-[#A63D12] hover:underline"
                    >
                      {t.forgotPassword}
                    </Link>
                  </div>
                </div>

                <MagneticButton className="w-full">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-11 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer shadow-[0_6px_16px_rgba(194,74,24,0.22)]"
                  >
                    {submitting ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>{t.signingIn}</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-4 h-4" aria-hidden="true" />
                        <span>{t.signInBtn}</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </MagneticButton>

                <div className="pt-3 border-t border-[#EFE5DA] flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B615A]">
                  <span>{t.firstTime}</span>
                  <div className="flex items-center gap-3">
                    <Link
                      href="/citizen"
                      className="font-semibold text-[#6B4A35] hover:text-[#C24A18] hover:underline"
                    >
                      {t.submitWithoutAccount}
                    </Link>
                    <Link
                      href="/signup"
                      className="font-semibold text-[#C24A18] hover:text-[#A63D12] hover:underline inline-flex items-center gap-1"
                    >
                      {t.createAccount}
                    </Link>
                  </div>
                </div>
              </form>
            </section>
            </div>
          </div>
        </div>
      </main>

      <LandingFooter lang={lang} />
    </div>
  );
}
