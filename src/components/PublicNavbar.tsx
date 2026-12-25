"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  FileText,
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
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { NAV_COPY, type LangCode } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";
import { usePortalSession } from "@/lib/use-portal-session";
import type { SessionContext } from "@/lib/types";

interface PublicNavbarProps {
  activePath?: "home" | "submit" | "track" | "help" | "about" | "departments" | "login" | "signup" | "profile";
  lang?: LangCode;
  onChangeLang?: (code: LangCode) => void;
  initialSession?: SessionContext | null;
}

const LANG_OPTIONS: Array<{ code: LangCode; label: string }> = [
  { code: "en", label: "English (EN)" },
  { code: "hi", label: "हिंदी (HI)" },
  { code: "mr", label: "मराठी (MR)" },
];

export function PublicNavbar({
  activePath = "home",
  lang,
  onChangeLang,
  initialSession,
}: PublicNavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [langMenuOpen, setLangMenuOpen] = useState(false);
  const langRef = useRef<HTMLDivElement | null>(null);
  const [portalLang, setPortalLang] = usePortalLang();
  const { session, logout } = usePortalSession(initialSession);

  useEffect(() => {
    function handleOutsideClick(e: MouseEvent) {
      if (langRef.current && !langRef.current.contains(e.target as Node)) {
        setLangMenuOpen(false);
      }
    }
    document.addEventListener("click", handleOutsideClick);
    return () => document.removeEventListener("click", handleOutsideClick);
  }, []);

  const currentLang = lang ?? portalLang;
  const navT = NAV_COPY[currentLang];

  const isAuthenticated = Boolean(session.isAuthenticated && session.userId);
  const isCitizen = isAuthenticated && session.role === "CITIZEN";
  const isStaff = isAuthenticated && session.role !== "CITIZEN";

  function handleSelectLang(code: LangCode) {
    setPortalLang(code);
    if (onChangeLang) {
      onChangeLang(code);
    }
  }

  // Departments always hidden; Track Complaint visible ONLY for authenticated citizens (own cases)
  const navLinks = [
    { href: "/", label: navT.home, id: "home", icon: Home },
    { href: "/citizen?tab=help", label: navT.howItWorks, id: "help", icon: HelpCircle },
    ...(isCitizen
      ? [{ href: "/citizen?tab=track", label: navT.track, id: "track", icon: Search }]
      : []),
    { href: "/about", label: navT.aboutUs, id: "about", icon: Info },
  ] as const;

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md text-[#17212B] border-b border-[#E1E6EB] no-print">
      <div className="w-full px-4 sm:px-6 lg:px-10 xl:px-12 2xl:px-16 h-[64px] flex items-center justify-between gap-3">
        {/* Left: Official SamadhanSetu Brand Logo */}
        <Link
          href="/"
          prefetch={false}
          className="group flex items-center gap-2.5 shrink-0 py-1 pr-2 transition-opacity hover:opacity-95"
        >
          <div className="h-10 w-12 rounded-lg bg-white border border-[#E1E6EB] p-1 flex items-center justify-center shrink-0 shadow-2xs">
            <Image
              src="/brand/samadhansetu-mark.png"
              alt="SamadhanSetu Official Logo"
              width={44}
              height={28}
              className="h-7 w-auto object-contain"
              priority
            />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-heading font-bold text-[15px] tracking-tight leading-none text-[#173B5E]">
                {navT.brand}
              </span>
              <span className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded-[4px] text-[10px] font-semibold uppercase tracking-wider bg-[#EAF0F6] text-[#173B5E] border border-[#D1D9E0]">
                GOVTECH
              </span>
            </div>
            <div className="text-[11px] text-[#78838D] hidden xl:block mt-0.5 font-normal leading-none">
              {navT.subtitle}
            </div>
          </div>
        </Link>

        {/* Center Desktop Navigation */}
        <nav className="hidden lg:flex items-center gap-1" aria-label="Primary navigation">
          {navLinks.map((item) => {
            const isActive = activePath === item.id;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                aria-current={isActive ? "page" : undefined}
                className={`px-2.5 py-1.5 rounded-[8px] text-[13px] font-medium whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
                  isActive
                    ? "bg-[#EAF0F6] text-[#173B5E] font-semibold"
                    : "text-[#45515C] hover:text-[#17212B] hover:bg-[#F2F4F6]"
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isActive ? "text-[#D96B2B]" : "text-[#78838D]"
                  }`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Right Controls: Language + Citizen Portal + Auth / Citizen Profile */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="relative" ref={langRef}>
            <button
              type="button"
              aria-haspopup="listbox"
              aria-expanded={langMenuOpen}
              aria-label="Change language"
              title={`Change language (${currentLang.toUpperCase()})`}
              onClick={(e) => {
                e.stopPropagation();
                setLangMenuOpen((v) => !v);
              }}
              className="h-9 w-9 inline-flex items-center justify-center rounded-[8px] border border-[#D1D9E0] bg-white text-[#173B5E] hover:bg-[#F2F4F6] hover:border-[#173B5E] transition-colors cursor-pointer"
            >
              <Globe className="w-4 h-4" aria-hidden="true" />
            </button>
            {langMenuOpen && (
              <ul
                role="listbox"
                aria-label="Select display language"
                className="absolute right-0 mt-1.5 w-40 rounded-xl bg-white border border-[#E1E6EB] shadow-lg py-1 z-50 text-xs"
              >
                {LANG_OPTIONS.map((opt) => (
                  <li key={opt.code}>
                    <button
                      type="button"
                      onClick={() => {
                        handleSelectLang(opt.code);
                        setLangMenuOpen(false);
                      }}
                      className={`w-full text-left px-3 py-2 hover:bg-[#F2F4F6] cursor-pointer ${
                        currentLang === opt.code
                          ? "font-semibold text-[#D96B2B]"
                          : "text-[#17212B]"
                      }`}
                    >
                      {opt.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {isCitizen && (
            <Link
              href="/citizen?tab=submit"
              prefetch={false}
              className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[13px] font-medium transition-colors whitespace-nowrap border ${
                activePath === "submit"
                  ? "bg-[#EAF0F6] text-[#173B5E] border-[#173B5E]/30"
                  : "bg-white hover:bg-[#F2F4F6] text-[#17212B] border-[#D1D9E0]"
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 text-[#173B5E]" aria-hidden="true" />
              <span>{navT.citizenLogin}</span>
            </Link>
          )}

          {isCitizen ? (
            <>
              <Link
                href="/citizen/profile"
                prefetch={false}
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[13px] font-semibold transition-colors whitespace-nowrap ${
                  activePath === "profile"
                    ? "bg-[#142B40] text-white"
                    : "bg-[#D96B2B] hover:bg-[#BD5520] text-white shadow-xs"
                }`}
              >
                <User className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{navT.citizenProfile}</span>
              </Link>
              <button
                type="button"
                onClick={() => logout("/")}
                aria-label={navT.logout}
                title={navT.logout}
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] text-xs font-medium text-[#45515C] hover:text-rose-700 hover:bg-rose-50 border border-[#D1D9E0] bg-white transition-colors cursor-pointer whitespace-nowrap"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{navT.logout}</span>
              </button>
            </>
          ) : isStaff ? (
            <>
              <Link
                href={session.role === "ADMIN" ? "/admin" : "/staff"}
                prefetch={false}
                className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[13px] font-semibold bg-[#142B40] hover:bg-[#173B5E] text-white transition-colors whitespace-nowrap"
              >
                <LayoutDashboard className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{session.role === "ADMIN" ? "Admin Console" : "Staff Workbench"}</span>
              </Link>
              <button
                type="button"
                onClick={() => logout("/")}
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[8px] text-xs font-medium text-[#45515C] hover:text-rose-700 hover:bg-rose-50 border border-[#D1D9E0] bg-white transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{navT.logout}</span>
              </button>
            </>
          ) : (
            <>
              <Link
                href="/signup"
                prefetch={false}
                className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[13px] font-medium transition-colors whitespace-nowrap border ${
                  activePath === "signup"
                    ? "bg-[#EAF0F6] text-[#173B5E] border-[#173B5E]/30 font-semibold"
                    : "bg-white hover:bg-[#F2F4F6] text-[#173B5E] border-[#D1D9E0]"
                }`}
              >
                <UserPlus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{navT.signUp}</span>
              </Link>

              <Link
                href="/login"
                className={`hidden sm:inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-[8px] text-[13px] font-semibold transition-colors whitespace-nowrap ${
                  activePath === "login"
                    ? "bg-[#142B40] text-white"
                    : "bg-[#D96B2B] hover:bg-[#BD5520] text-white shadow-xs"
                }`}
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{navT.staffLogin}</span>
              </Link>
            </>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="public-mobile-menu"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            className="lg:hidden p-2 rounded-[8px] bg-[#F2F4F6] hover:bg-[#E1E6EB] text-[#17212B] border border-[#D1D9E0] transition-colors cursor-pointer"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Accessible Mobile & Tablet Menu */}
      {menuOpen && (
        <nav
          id="public-mobile-menu"
          aria-label="Mobile navigation"
          className="lg:hidden bg-white border-t border-[#E1E6EB] px-4 py-3 space-y-1.5 animate-fade-slide-up"
        >
          {navLinks.map((item) => {
            const isActive = activePath === item.id;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch={false}
                aria-current={isActive ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-[8px] text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-[#EAF0F6] text-[#173B5E] font-semibold"
                    : "text-[#45515C] hover:bg-[#F2F4F6]"
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {isActive && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-[4px] bg-[#FCEDE3] text-[#D96B2B]">
                    {navT.active}
                  </span>
                )}
              </Link>
            );
          })}

          <div className="pt-2 border-t border-[#E1E6EB] grid grid-cols-1 sm:grid-cols-3 gap-2">
            {isCitizen && (
              <Link
                href="/citizen?tab=submit"
                onClick={() => setMenuOpen(false)}
                className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-[8px] bg-white border border-[#D1D9E0] text-[#17212B] text-xs font-semibold"
              >
                <FileText className="w-3.5 h-3.5 text-[#173B5E]" />
                <span>{navT.citizenLogin}</span>
              </Link>
            )}

            {isCitizen ? (
              <>
                <Link
                  href="/citizen/profile"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-[8px] bg-[#D96B2B] text-white text-xs font-semibold"
                >
                  <User className="w-3.5 h-3.5" />
                  <span>{navT.citizenProfile}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    logout("/");
                  }}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-[8px] bg-white border border-[#D1D9E0] text-rose-700 text-xs font-semibold cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{navT.logout}</span>
                </button>
              </>
            ) : isStaff ? (
              <>
                <Link
                  href={session.role === "ADMIN" ? "/admin" : "/staff"}
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-[8px] bg-[#142B40] text-white text-xs font-semibold"
                >
                  <LayoutDashboard className="w-3.5 h-3.5" />
                  <span>{session.role === "ADMIN" ? "Admin Console" : "Staff Workbench"}</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    logout("/");
                  }}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-[8px] bg-white border border-[#D1D9E0] text-rose-700 text-xs font-semibold cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{navT.logout}</span>
                </button>
              </>
            ) : (
              <>
                <Link
                  href="/signup"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-[8px] bg-white border border-[#D1D9E0] text-[#173B5E] text-xs font-semibold"
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  <span>{navT.signUp}</span>
                </Link>
                <Link
                  href="/login"
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-[8px] bg-[#D96B2B] text-white text-xs font-semibold"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>{navT.staffLogin}</span>
                </Link>
              </>
            )}
          </div>
        </nav>
      )}
    </header>
  );
}
