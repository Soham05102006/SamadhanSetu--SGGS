"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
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
import type { UserRole } from "@/lib/types";

export default function LoginPage() {
  const router = useRouter();
  const [lang, setLang] = usePortalLang();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    router.prefetch("/staff");
  }, [router]);

  function redirectAfterLogin(role: UserRole, mustChangePassword?: boolean) {
    if (mustChangePassword) {
      router.replace("/change-password");
      return;
    }
    const rawNext =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search).get("next")
        : null;
    const safeNext =
      rawNext && rawNext.startsWith("/") && !rawNext.startsWith("//") ? rawNext : null;

    if (role === "CITIZEN") {
      router.replace(safeNext && safeNext.startsWith("/citizen") ? safeNext : "/citizen/profile");
    } else if (role === "ADMIN") {
      router.replace("/admin");
    } else if (role === "DEPT_STAFF") {
      router.replace("/field-staff");
    } else {
      router.replace("/staff");
    }
  }

  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Please enter both Email / User ID and Password.");
      return;
    }

    setSubmitting(true);
    let redirected = false;
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Invalid credentials.");
        return;
      }
      redirected = true;
      redirectAfterLogin(
        (data.session?.role as UserRole) ?? "CITIZEN",
        Boolean(data.session?.mustChangePassword)
      );
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      if (!redirected) {
        setSubmitting(false);
      }
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-[#FDF8F3] to-[#FAEFE4] text-[#15110E] font-sans antialiased">
      <LandingNavbar activePath="login" lang={lang} onChangeLang={setLang} />

      <main className="flex-1 flex items-center justify-center w-full max-w-6xl mx-auto px-4 sm:px-6 py-8 sm:py-12">
        <div className="w-full space-y-5">
          <div>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFDFB] border border-[#E5D6C6] hover:border-[#C24A18] text-xs font-semibold text-[#2B2420] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Back to Home</span>
            </Link>
          </div>
          <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-center">
            {/* Left Hero & Trust Column */}
            <div className="lg:col-span-7 space-y-5 min-w-0">
              <div>
                <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-[11px] font-semibold tracking-wide uppercase text-[#6B4A35]">
                  <span className="w-2 h-2 rounded-full bg-[#C24A18]" aria-hidden="true" />
                  Citizen &amp; Officer Access • Nanded District
                </span>
              </div>

            <div className="space-y-3">
              <h1 className="font-serif text-3xl sm:text-4xl lg:text-[42px] font-bold leading-[1.12] tracking-tight text-[#15110E]">
                Manage All Your{" "}
                <span className="text-[#C24A18]">Grievances</span> in One Place.
              </h1>
              <p className="text-sm sm:text-base text-[#5D534A] max-w-xl leading-relaxed">
                Sign in with your Email or User ID to view past submissions, respond to officer clarifications, and download resolution receipts.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="rounded-xl bg-[#FFFDFB] border border-[#E9DDD0] p-4 shadow-[0_4px_14px_rgba(120,80,40,0.04)]">
                <p className="text-xs sm:text-sm font-bold text-[#15110E]">
                  Real-Time Email &amp; Web Alerts
                </p>
                <p className="text-xs text-[#6B615A] mt-1 leading-relaxed">
                  Instant updates at every departmental handoff and status change.
                </p>
              </div>
              <div className="rounded-xl bg-[#FFFDFB] border border-[#E9DDD0] p-4 shadow-[0_4px_14px_rgba(120,80,40,0.04)]">
                <p className="text-xs sm:text-sm font-bold text-[#15110E]">
                  Feedback &amp; Reopen Rights
                </p>
                <p className="text-xs text-[#6B615A] mt-1 leading-relaxed">
                  Verify work quality with evidence before final grievance closure.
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
                    Portal Sign In
                  </p>
                  <h2 className="font-serif text-xl sm:text-2xl font-bold text-[#15110E] mt-0.5">
                    Welcome Back
                  </h2>
                  <p className="text-xs text-[#6B615A] mt-0.5">
                    Enter your registered Email or User ID and password.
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
                    Email or User ID
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      id="login-email"
                      type="text"
                      autoComplete="username"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="Enter Email or User ID..."
                      className="w-full h-11 pl-9 pr-3 rounded-[10px] border border-[#E5D6C6] bg-[#FDFBF8] focus:bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="login-password" className="block text-[11px] font-bold uppercase tracking-wide text-[#4A423B]">
                    Password
                  </label>
                  <div className="relative">
                    <KeyRound className="w-4 h-4 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
                    <input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter password..."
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
                      Forgot password?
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
                        <span>Signing in...</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-4 h-4" aria-hidden="true" />
                        <span>Sign In to Portal</span>
                        <ArrowRight className="w-4 h-4" aria-hidden="true" />
                      </>
                    )}
                  </button>
                </MagneticButton>

                <div className="pt-3 border-t border-[#EFE5DA] flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B615A]">
                  <span>First time filing?</span>
                  <div className="flex items-center gap-3">
                    <Link
                      href="/citizen"
                      className="font-semibold text-[#6B4A35] hover:text-[#C24A18] hover:underline"
                    >
                      Submit without account →
                    </Link>
                    <Link
                      href="/signup"
                      className="font-semibold text-[#C24A18] hover:text-[#A63D12] hover:underline inline-flex items-center gap-1"
                    >
                      Create Account →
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
