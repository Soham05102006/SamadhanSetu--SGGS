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

  const remainingIssues = validatePasswordComplexity(password);
  const remainingSet = new Set(remainingIssues);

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
              Citizen Registration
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
                  Register for Nanded District SamadhanSetu to submit and track grievances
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

              <div className="space-y-1.5">
                <label htmlFor="signup-email" className="block text-xs font-semibold text-[#15110E]">
                  Email Address <span className="text-rose-600">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                  <input
                    id="signup-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full h-11 pl-9 pr-3 rounded-[10px] border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label htmlFor="signup-mobile" className="block text-xs font-semibold text-[#15110E]">
                    Mobile Number
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      id="signup-mobile"
                      type="tel"
                      value={mobile}
                      onChange={(e) => setMobile(e.target.value)}
                      placeholder="10-digit number (optional)"
                      className="w-full h-11 pl-9 pr-3 rounded-[10px] border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                    />
                  </div>
                </div>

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
                disabled={submitting}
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
                    <span>Create Citizen Account</span>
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
