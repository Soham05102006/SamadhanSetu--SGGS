"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Globe,
  HelpCircle,
  Home,
  Info,
  LayoutDashboard,
  LogIn,
  LogOut,
  Menu,
  Search,
  User,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { NAV_COPY, type LangCode } from "@/lib/i18n";
import { usePortalSession } from "@/lib/use-portal-session";
import type { SessionContext } from "@/lib/types";

interface LandingNavbarProps {
  activePath?: "home" | "submit" | "track" | "help" | "about" | "departments" | "login" | "signup" | "profile";
  lang: LangCode;
  onChangeLang: (code: LangCode) => void;
  initialSession?: SessionContext | null;
}

const LANG_OPTIONS: Array<{ code: LangCode; label: string }> = [
  { code: "en", label: "English (EN)" },
  { code: "hi", label: "हिन्दी (HI)" },
  { code: "mr", label: "मराठी (MR)" },
];

export function LandingNavbar({
  activePath = "home",
  lang,
  onChangeLang,
  initialSession,
}: LandingNavbarProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langRef = useRef<HTMLDivElement | null>(null);
  const navT = NAV_COPY[lang];
  const { session, logout } = usePortalSession(initialSession);

  const isAuthenticated = Boolean(session.isAuthenticated && session.userId);
  const isCitizen = isAuthenticated && session.role === "CITIZEN";
  const isStaff = isAuthenticated && session.role !== "CITIZEN";

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (langRef.current && !langRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    }
    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, []);

  return (
    <>
      {/* Thin 4px Black Top Accent Bar */}
      <div className="h-1 w-full bg-[#111111]" aria-hidden="true" />

      {/* Sticky Top Navbar (~62px) */}
      <header className="bg-[#FFFCF8] border-b border-[#EFE5DA] sticky top-0 z-40">
        <div className="max-w-[1440px] mx-auto px-6 lg:px-12 h-[62px] flex items-center justify-between gap-4">
          {/* Brand */}
          <Link
            href="/"
            className="flex items-center gap-2.5 shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C24A18] rounded-lg"
          >
            <Image
              src="/images/landing/samadhansetu-round-logo.png"
              alt="SamadhanSetu logo"
              width={36}
              height={36}
              className="w-9 h-9 rounded-full object-contain shrink-0"
              priority
            />
            <div className="leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="text-[15px] font-semibold text-[#15110E]">
                  {navT.brand}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#F7E3D3] text-[#A63D12] text-[10px] font-semibold uppercase tracking-wider">
                  GOVTECH
                </span>
              </div>
              <span className="hidden sm:block text-[11px] text-[#6B615A]">
                {navT.subtitle}
              </span>
            </div>
          </Link>

          {/* Center Navigation: Home, How It Works, (Track Complaint for signed-in Citizen), About Us */}
          <nav
            aria-label="Main navigation"
            className="hidden xl:flex items-center gap-6 text-[13px] font-medium text-[#2B2420]"
          >
            <Link
              href="/"
              aria-current={activePath === "home" ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 transition-colors ${
                activePath === "home" ? "text-[#C24A18] font-semibold" : "hover:text-[#C24A18]"
              }`}
            >
              <Home className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{navT.home}</span>
            </Link>
            <Link
              href="/citizen?tab=help"
              aria-current={activePath === "help" ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 transition-colors ${
                activePath === "help" ? "text-[#C24A18] font-semibold" : "hover:text-[#C24A18]"
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{navT.howItWorks}</span>
            </Link>
            {isCitizen && (
              <Link
                href="/citizen?tab=track"
                aria-current={activePath === "track" ? "page" : undefined}
                className={`inline-flex items-center gap-1.5 transition-colors ${
                  activePath === "track" ? "text-[#C24A18] font-semibold" : "hover:text-[#C24A18]"
                }`}
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{navT.track}</span>
              </Link>
            )}
            <Link
              href="/about"
              aria-current={activePath === "about" ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 transition-colors ${
                activePath === "about" ? "text-[#C24A18] font-semibold" : "hover:text-[#C24A18]"
              }`}
            >
              <Info className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{navT.aboutUs}</span>
            </Link>
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-2 shrink-0">
            <div className="relative" ref={langRef}>
              <button
                type="button"
                aria-haspopup="listbox"
                aria-expanded={langMenuOpen}
                aria-label="Change language"
                title={`Change language (${lang.toUpperCase()})`}
                onClick={(e) => {
                  e.stopPropagation();
                  setLangMenuOpen((v) => !v);
                }}
                className="h-9 w-9 inline-flex items-center justify-center rounded-lg border border-[#E9DDD0] bg-[#FFFDFB] text-[#15110E] hover:border-[#C24A18] hover:text-[#C24A18] transition-colors cursor-pointer"
              >
                <Globe className="w-4 h-4" aria-hidden="true" />
              </button>
              {langMenuOpen && (
                <ul
                  role="listbox"
                  aria-label="Select display language"
                  className="absolute right-0 mt-1.5 w-40 rounded-xl bg-[#FFFDFB] border border-[#E9DDD0] shadow-[0_10px_30px_rgba(120,80,40,0.10)] py-1 z-50 text-xs"
                >
                  {LANG_OPTIONS.map((opt) => (
                    <li key={opt.code}>
                      <button
                        type="button"
                        onClick={() => {
                          onChangeLang(opt.code);
                          setLangMenuOpen(false);
                        }}
                        className={`w-full text-left px-3 py-2 hover:bg-[#F7ECDF] cursor-pointer ${
                          lang === opt.code
                            ? "font-semibold text-[#C24A18]"
                            : "text-[#15110E]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <Link
              href="/citizen?tab=submit"
              className={`hidden md:inline-flex h-9 px-3 rounded-[10px] border text-[13px] font-medium items-center gap-1.5 transition-colors whitespace-nowrap ${
                activePath === "submit"
                  ? "border-[#C24A18] bg-[#FCEEE5] text-[#C24A18] font-semibold"
                  : "border-[#E5D6C6] bg-[#FFFDFB] hover:bg-[#FBF4EC] text-[#2B2420]"
              }`}
            >
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{navT.citizenLogin}</span>
            </Link>

            {isCitizen ? (
              <>
                <Link
                  href="/citizen/profile"
                  className={`hidden sm:inline-flex h-9 px-3.5 rounded-[10px] text-[13px] font-semibold items-center gap-1.5 transition-colors whitespace-nowrap ${
                    activePath === "profile"
                      ? "bg-[#15110E] text-white"
                      : "bg-[#C24A18] hover:bg-[#A63D12] text-white"
                  }`}
                >
                  <User className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{navT.citizenProfile}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => logout("/")}
                  className="hidden sm:inline-flex h-9 px-3 rounded-[10px] border border-[#E5D6C6] bg-[#FFFDFB] hover:bg-rose-50 hover:text-rose-700 text-[#4A423B] text-xs font-medium items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{navT.logout}</span>
                </button>
              </>
            ) : isStaff ? (
              <>
                <Link
                  href={session.role === "ADMIN" ? "/admin" : "/staff"}
                  className="hidden sm:inline-flex h-9 px-3.5 rounded-[10px] bg-[#173B5E] hover:bg-[#142B40] text-white text-[13px] font-semibold items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{session.role === "ADMIN" ? "Admin Console" : "Staff Workbench"}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => logout("/")}
                  className="hidden sm:inline-flex h-9 px-3 rounded-[10px] border border-[#E5D6C6] bg-[#FFFDFB] hover:bg-rose-50 hover:text-rose-700 text-[#4A423B] text-xs font-medium items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{navT.logout}</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/signup"
                  aria-current={activePath === "signup" ? "page" : undefined}
                  className={`hidden sm:inline-flex h-9 px-3 rounded-[10px] border text-[13px] font-medium items-center gap-1.5 transition-colors whitespace-nowrap ${
                    activePath === "signup"
                      ? "border-[#C24A18] bg-[#FCEEE5] text-[#C24A18] font-semibold"
                      : "border-[#E5D6C6] bg-[#FFFDFB] hover:bg-[#FBF4EC] text-[#2B2420]"
                  }`}
                >
                  <UserPlus className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
                  <span>{navT.signUp}</span>
                </Link>

                <Link
                  href="/login"
                  aria-current={activePath === "login" ? "page" : undefined}
                  className={`hidden sm:inline-flex h-9 px-3.5 rounded-[10px] text-white text-[13px] font-semibold items-center gap-1.5 transition-colors whitespace-nowrap ${
                    activePath === "login"
                      ? "bg-[#15110E]"
                      : "bg-[#C24A18] hover:bg-[#A63D12]"
                  }`}
                >
                  <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{navT.staffLogin}</span>
                </Link>
              </>
            )}

            <button
              type="button"
              onClick={() => setMobileOpen((v) => !v)}
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
              className="xl:hidden h-9 w-9 rounded-lg border border-[#E9DDD0] bg-[#FFFDFB] text-[#15110E] inline-flex items-center justify-center hover:border-[#C24A18] transition-colors cursor-pointer"
            >
              {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {/* Mobile Navigation Drawer */}
        {mobileOpen && (
          <div
            id="mobile-nav-drawer"
            className="xl:hidden border-t border-[#EFE5DA] bg-[#FFFCF8] px-6 py-4 space-y-3"
          >
            <nav
              aria-label="Mobile navigation"
              className="flex flex-col gap-2 text-sm font-medium text-[#2B2420]"
            >
              <Link
                href="/"
                aria-current={activePath === "home" ? "page" : undefined}
                onClick={() => setMobileOpen(false)}
                className={`py-1.5 ${
                  activePath === "home" ? "text-[#C24A18] font-semibold" : "hover:text-[#C24A18]"
                }`}
              >
                {navT.home}
              </Link>
              <Link
                href="/citizen?tab=help"
                onClick={() => setMobileOpen(false)}
                className="py-1.5 hover:text-[#C24A18]"
              >
                {navT.howItWorks}
              </Link>
              {isCitizen && (
                <Link
                  href="/citizen?tab=track"
                  onClick={() => setMobileOpen(false)}
                  className="py-1.5 hover:text-[#C24A18]"
                >
                  {navT.track}
                </Link>
              )}
              <Link
                href="/about"
                aria-current={activePath === "about" ? "page" : undefined}
                onClick={() => setMobileOpen(false)}
                className={`py-1.5 ${
                  activePath === "about" ? "text-[#C24A18] font-semibold" : "hover:text-[#C24A18]"
                }`}
              >
                {navT.aboutUs}
              </Link>
            </nav>

            <div className="flex items-center gap-2 pt-2 border-t border-[#EFE5DA]">
              {LANG_OPTIONS.map((opt) => (
                <button
                  key={opt.code}
                  type="button"
                  onClick={() => onChangeLang(opt.code)}
                  className={`px-2.5 py-1 rounded-md text-xs border cursor-pointer ${
                    lang === opt.code
                      ? "bg-[#FCEEE5] border-[#C24A18] text-[#C24A18] font-semibold"
                      : "bg-[#FFFDFB] border-[#E9DDD0] text-[#4A423B]"
                  }`}
                >
                  {opt.code.toUpperCase()}
                </button>
              ))}
            </div>

            <div className="pt-2 border-t border-[#EFE5DA] flex flex-wrap gap-2">
              <Link
                href="/citizen?tab=submit"
                onClick={() => setMobileOpen(false)}
                className="flex-1 h-9 px-3 rounded-lg border border-[#E5D6C6] bg-[#FFFDFB] text-xs font-medium text-[#2B2420] inline-flex items-center justify-center"
              >
                {navT.citizenLogin}
              </Link>

              {isCitizen ? (
                <>
                  <Link
                    href="/citizen/profile"
                    onClick={() => setMobileOpen(false)}
                    className="flex-1 h-9 px-3 rounded-lg bg-[#C24A18] text-white text-xs font-semibold inline-flex items-center justify-center gap-1"
                  >
                    <User className="w-3.5 h-3.5" />
                    <span>{navT.citizenProfile}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      logout("/");
                    }}
                    className="h-9 px-3 rounded-lg border border-[#E5D6C6] bg-[#FFFDFB] text-rose-700 text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{navT.logout}</span>
                  </button>
                </>
              ) : isStaff ? (
                <>
                  <Link
                    href={session.role === "ADMIN" ? "/admin" : "/staff"}
                    onClick={() => setMobileOpen(false)}
                    className="flex-1 h-9 px-3 rounded-lg bg-[#173B5E] text-white text-xs font-semibold inline-flex items-center justify-center"
                  >
                    {session.role === "ADMIN" ? "Admin Console" : "Staff Workbench"}
                  </Link>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileOpen(false);
                      logout("/");
                    }}
                    className="h-9 px-3 rounded-lg border border-[#E5D6C6] bg-[#FFFDFB] text-rose-700 text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{navT.logout}</span>
                  </button>
                </>
              ) : (
                <>
                  <Link
                    href="/signup"
                    onClick={() => setMobileOpen(false)}
                    className="flex-1 h-9 px-3 rounded-lg border border-[#E5D6C6] bg-[#FFFDFB] text-[#15110E] text-xs font-semibold inline-flex items-center justify-center"
                  >
                    {navT.signUp}
                  </Link>
                  <Link
                    href="/login"
                    onClick={() => setMobileOpen(false)}
                    className="flex-1 h-9 px-3 rounded-lg bg-[#C24A18] text-white text-xs font-semibold inline-flex items-center justify-center"
                  >
                    {navT.staffLogin}
                  </Link>
                </>
              )}
            </div>
          </div>
        )}
      </header>
    </>
  );
}
