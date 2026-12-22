"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Building2,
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
} from "lucide-react";
import {
  MobileNavDrawer,
  type NavActivePath,
} from "@/components/landing/MobileNavDrawer";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { NAV_COPY, type LangCode } from "@/lib/i18n";
import { usePortalSession } from "@/lib/use-portal-session";
import type { SessionContext } from "@/lib/types";

interface LandingNavbarProps {
  activePath?: NavActivePath;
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
  const hamburgerRef = useRef<HTMLButtonElement | null>(null);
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
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setLangMenuOpen(false);
      }
    }
    document.addEventListener("click", handleOutsideClick);
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("click", handleOutsideClick);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const mobileAccountHref = isCitizen
    ? "/citizen/profile"
    : isStaff
      ? session.role === "ADMIN"
        ? "/admin"
        : "/staff"
      : "/login";

  const mobileAccountLabel = isCitizen
    ? navT.citizenProfile
    : isStaff
      ? session.role === "ADMIN"
        ? "Admin Console"
        : "Staff Workbench"
      : navT.staffLogin;

  return (
    <>
      {/* Thin 4px Black Top Accent Bar */}
      <div className="h-1 w-full bg-[#111111]" aria-hidden="true" />

      {/* Sticky Top Navbar (~62px) */}
      <header className="bg-[#FFFCF8]/95 backdrop-blur-md border-b border-[#EFE5DA] sticky top-0 z-40">
        <div className="max-w-[1440px] mx-auto px-3 sm:px-6 lg:px-10 xl:px-12 h-[62px] flex items-center justify-between gap-2 sm:gap-4">
          {/* Left: Hamburger (mobile/tablet) + Brand */}
          <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink">
            <button
              ref={hamburgerRef}
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-expanded={mobileOpen}
              aria-controls="mobile-nav-drawer"
              aria-label="Open navigation menu"
              className="xl:hidden h-10 w-10 -ml-0.5 rounded-xl border border-[#E9DDD0] bg-[#FFFDFB] text-[#15110E] hover:border-[#C24A18] hover:text-[#C24A18] active:scale-95 inline-flex items-center justify-center transition-all cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <Link
              href="/"
              className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C24A18] rounded-lg"
            >
              <Image
                src="/images/landing/samadhansetu-round-logo.png"
                alt="SamadhanSetu logo"
                width={36}
                height={36}
                className="w-8 h-8 sm:w-9 sm:h-9 rounded-full object-contain shrink-0"
                priority
              />
              <div className="leading-tight min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-[14px] sm:text-[15px] font-semibold text-[#15110E] truncate">
                    {navT.brand}
                  </span>
                  <span className="hidden xs:inline-flex px-1.5 py-0.5 rounded bg-[#F7E3D3] text-[#A63D12] text-[10px] font-semibold uppercase tracking-wider shrink-0">
                    GOVTECH
                  </span>
                </div>
                <span className="hidden sm:block text-[11px] text-[#6B615A] truncate">
                  {navT.subtitle}
                </span>
              </div>
            </Link>
          </div>

          {/* Center Navigation (Desktop & Laptop >= xl) */}
          <nav
            aria-label="Main navigation"
            className="hidden xl:flex items-center gap-6 text-[13px] font-medium text-[#2B2420]"
          >
            <Link
              href="/"
              aria-current={activePath === "home" ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 transition-colors ${
                activePath === "home"
                  ? "text-[#C24A18] font-semibold"
                  : "hover:text-[#C24A18]"
              }`}
            >
              <Home className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{navT.home}</span>
            </Link>
            <Link
              href="/about"
              aria-current={activePath === "about" ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 transition-colors ${
                activePath === "about"
                  ? "text-[#C24A18] font-semibold"
                  : "hover:text-[#C24A18]"
              }`}
            >
              <Info className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{navT.aboutUs}</span>
            </Link>
            <Link
              href="/departments"
              aria-current={activePath === "departments" ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 transition-colors ${
                activePath === "departments"
                  ? "text-[#C24A18] font-semibold"
                  : "hover:text-[#C24A18]"
              }`}
            >
              <Building2 className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{navT.departments}</span>
            </Link>
            <Link
              href="/citizen?tab=help"
              aria-current={activePath === "help" ? "page" : undefined}
              className={`inline-flex items-center gap-1.5 transition-colors ${
                activePath === "help"
                  ? "text-[#C24A18] font-semibold"
                  : "hover:text-[#C24A18]"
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
                  activePath === "track"
                    ? "text-[#C24A18] font-semibold"
                    : "hover:text-[#C24A18]"
                }`}
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{navT.track}</span>
              </Link>
            )}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Global Light / Dark Mode Toggle */}
            <ThemeToggle variant="icon" />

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
                  className="absolute right-0 mt-1.5 w-40 rounded-xl bg-[#FFFDFB] border border-[#E9DDD0] shadow-[0_10px_30px_rgba(120,80,40,0.10)] py-1 z-50 text-xs animate-menu-down"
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

            {/* Compact mobile account/login icon button (< sm) */}
            <Link
              href={mobileAccountHref}
              aria-label={mobileAccountLabel}
              title={mobileAccountLabel}
              className={`sm:hidden h-9 w-9 inline-flex items-center justify-center rounded-lg transition-colors shrink-0 ${
                isStaff
                  ? "bg-[#173B5E] text-white hover:bg-[#102D49]"
                  : "bg-[#C24A18] text-white hover:bg-[#A63D12]"
              }`}
            >
              {isCitizen ? (
                <User className="w-4 h-4" aria-hidden="true" />
              ) : isStaff ? (
                <LayoutDashboard className="w-4 h-4" aria-hidden="true" />
              ) : (
                <LogIn className="w-4 h-4" aria-hidden="true" />
              )}
            </Link>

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
                  <span>
                    {session.role === "ADMIN" ? "Admin Console" : "Staff Workbench"}
                  </span>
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
          </div>
        </div>
      </header>

      {/* Reusable Left-Side Slide-Out Mobile Navigation Drawer */}
      <MobileNavDrawer
        open={mobileOpen}
        onClose={() => setMobileOpen(false)}
        activePath={activePath}
        lang={lang}
        onChangeLang={onChangeLang}
        session={session}
        onLogout={logout}
        triggerRef={hamburgerRef}
      />
    </>
  );
}
