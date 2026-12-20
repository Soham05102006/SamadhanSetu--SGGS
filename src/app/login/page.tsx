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
  Shield,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import { PublicFooter } from "@/components/PublicFooter";
import { PublicNavbar } from "@/components/PublicNavbar";
import type { UserRole } from "@/lib/types";

type PortalTab = "CITIZEN" | "OFFICER" | "ADMIN";

const PORTAL_TABS: Array<{
  id: PortalTab;
  title: string;
  subtitle: string;
  placeholderEmail: string;
  icon: typeof Users;
  accentBg: string;
}> = [
  {
    id: "CITIZEN",
    title: "Citizen Login",
    subtitle: "Submit complaints in EN/HI/MR, track status, and reply to officer queries.",
    placeholderEmail: "citizen@nanded.samadhansetu.in",
    icon: Users,
    accentBg: "bg-[#287A59]",
  },
  {
    id: "OFFICER",
    title: "Officer Login",
    subtitle: "Department Officers (D001–D020) and Category Grievance Officers.",
    placeholderEmail: "officer@nanded.samadhansetu.in",
    icon: UserCheck,
    accentBg: "bg-[#D96B2B]",
  },
  {
    id: "ADMIN",
    title: "Admin Login",
    subtitle: "System Administrator console for district-wide analytics, SLA, and RBAC.",
    placeholderEmail: "admin@nanded.samadhansetu.in",
    icon: Shield,
    accentBg: "bg-[#173B5E]",
  },
];

export default function LoginPage() {
  const router = useRouter();
  const [portalTab, setPortalTab] = useState<PortalTab>("CITIZEN");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = params.get("tab")?.toUpperCase();
    if (t === "CITIZEN" || t === "OFFICER" || t === "ADMIN") {
      setPortalTab(t);
    }
  }, []);

  const tabMeta = PORTAL_TABS.find((t) => t.id === portalTab) ?? PORTAL_TABS[0];

  function redirectAfterLogin(role: UserRole) {
    if (role === "CITIZEN") router.push("/citizen");
    else if (role === "ADMIN") router.push("/admin");
    else router.push("/staff");
    router.refresh();
  }

  async function handlePasswordLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Please enter both Email / User ID and Password.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          portalRole: portalTab,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Invalid credentials.");
        return;
      }
      redirectAfterLogin((data.session?.role as UserRole) ?? "CITIZEN");
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-[#17212B]">
      <PublicNavbar activePath="login" />

      <main className="flex-1 flex flex-col items-center justify-center w-full px-4 sm:px-6 py-8 sm:py-12">
        <div className="w-full max-w-md space-y-4">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#E1E6EB] text-xs text-[#173B5E] font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-[#287A59]" />
              SamadhanSetu Login
            </span>

            <Link
              href="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-[#D1D9E0] text-xs font-semibold text-[#173B5E] hover:bg-[#F2F4F6] transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Back to Home</span>
            </Link>
          </div>

          <section className="bg-white rounded-2xl border border-[#E1E6EB] shadow-sm overflow-hidden">
            {/* Official Logo Banner */}
            <div className="bg-white px-5 pt-5 pb-3 flex justify-center border-b border-[#E9EDF0]">
              <Image
                src="/brand/samadhansetu-logo.png"
                alt="SamadhanSetu — Bridging Citizens & Government"
                width={200}
                height={139}
                className="h-20 w-auto object-contain"
                priority
              />
            </div>

            <div className="bg-[#142B40] px-5 py-3.5 text-[#F6F8FA] flex items-center gap-3">
              <div className="w-9 h-9 rounded-lg bg-white/10 border border-white/15 flex items-center justify-center shrink-0">
                <Landmark className="w-4 h-4 text-[#E59866]" />
              </div>
              <div>
                <h1 className="font-heading text-base font-bold leading-tight text-white">Sign In to SamadhanSetu</h1>
                <p className="text-[11px] text-[#B8C7D6] mt-0.5">
                  Select your portal and enter your credentials
                </p>
              </div>
            </div>

            {/* 3 Role Tabs */}
            <div
              className="grid grid-cols-3 border-b border-[#E1E6EB] bg-[#F2F4F6] p-1.5 gap-1.5"
              role="tablist"
              aria-label="Select login portal"
            >
              {PORTAL_TABS.map((tab) => {
                const Icon = tab.icon;
                const active = portalTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => {
                      setPortalTab(tab.id);
                      setError(null);
                      setEmail("");
                      setPassword("");
                    }}
                    className={`py-2 px-2 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer ${
                      active
                        ? `${tab.accentBg} text-white shadow-2xs`
                        : "text-[#45515C] hover:bg-white hover:text-[#17212B]"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5 shrink-0" />
                    <span>{tab.title.replace(" Login", "")}</span>
                  </button>
                );
              })}
            </div>

            <form onSubmit={handlePasswordLogin} className="p-5 space-y-4">
              <div className="rounded-lg bg-[#F2F6FA] border border-[#E1E6EB] px-3.5 py-2.5 text-xs text-[#45515C]">
                <span className="font-bold text-[#173B5E]">{tabMeta.title}: </span>
                {tabMeta.subtitle}
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900 flex items-start gap-2"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-700" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-1.5">
                <label htmlFor="login-email" className="block text-xs font-semibold text-[#17212B]">
                  Email or User ID
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#78838D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-email"
                    type="text"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder={tabMeta.placeholderEmail}
                    className="w-full h-11 pl-9 pr-3 rounded-lg border border-[#D1D9E0] bg-white focus:border-[#173B5E] focus:ring-2 focus:ring-[#173B5E]/15 focus:outline-none text-xs sm:text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="login-password" className="block text-xs font-semibold text-[#17212B]">
                  Password
                </label>
                <div className="relative">
                  <KeyRound className="w-4 h-4 text-[#78838D] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    id="login-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password..."
                    className="w-full h-11 pl-9 pr-10 rounded-lg border border-[#D1D9E0] bg-white focus:border-[#173B5E] focus:ring-2 focus:ring-[#173B5E]/15 focus:outline-none text-xs sm:text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#78838D] hover:text-[#17212B]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full h-11 rounded-lg bg-[#D96B2B] hover:bg-[#BD5520] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-50 cursor-pointer"
              >
                {submitting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <Lock className="w-4 h-4" />
                    <span>Sign In ({tabMeta.title})</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>

              <div className="pt-2 border-t border-[#E9EDF0] flex flex-wrap items-center justify-between gap-2 text-xs text-[#78838D]">
                <span>New citizen on SamadhanSetu?</span>
                <Link
                  href="/signup"
                  className="font-semibold text-[#173B5E] hover:text-[#D96B2B] hover:underline inline-flex items-center gap-1"
                >
                  Create Citizen Account →
                </Link>
              </div>
            </form>
          </section>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
