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

      <main className="flex-1 flex flex-col items-center justify-center w-full px-3.5 sm:px-6 py-6 sm:py-12">
        <div className="w-full max-w-md space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-xs text-[#15110E] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-[#C24A18] shrink-0" aria-hidden="true" />
              SamadhanSetu Login
            </span>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#FFFDFB] border border-[#E5D6C6] hover:border-[#C24A18] text-xs font-semibold text-[#2B2420] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Back to Home</span>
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

            <div className="bg-[#1B1612] px-4 sm:px-5 py-3.5 text-[#FDF8F3] flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-[#2B231D] border border-[#453A31] flex items-center justify-center shrink-0">
                <Landmark className="w-4 h-4 text-[#E59866]" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h1 className="font-serif text-base font-bold leading-tight text-[#FDF8F3]">
                  Sign In to SamadhanSetu
                </h1>
                <p className="text-[11px] text-[#C8BDB2] mt-0.5">
                  Enter your Email or User ID and Password to open your portal
                </p>
              </div>
            </div>

            <form
              onSubmit={handlePasswordLogin}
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
                <label htmlFor="login-email" className="block text-xs font-semibold text-[#15110E]">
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
                    className="w-full h-11 pl-9 pr-3 rounded-[10px] border border-[#E5D6C6] bg-white focus:border-[#C24A18] focus:ring-2 focus:ring-[#C24A18]/15 focus:outline-none text-xs sm:text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="login-password" className="block text-xs font-semibold text-[#15110E]">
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

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" aria-hidden="true" />
                    <span>Sign In</span>
                    <ArrowRight className="w-4 h-4" aria-hidden="true" />
                  </>
                )}
              </button>

              <div className="pt-2 border-t border-[#EFE5DA] flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B615A]">
                <span>New citizen on SamadhanSetu?</span>
                <Link
                  href="/signup"
                  className="font-semibold text-[#C24A18] hover:text-[#A63D12] hover:underline inline-flex items-center gap-1"
                >
                  Create Citizen Account →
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
