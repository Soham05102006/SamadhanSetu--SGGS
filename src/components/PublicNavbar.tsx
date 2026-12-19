"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Building2,
  FileText,
  Globe,
  HelpCircle,
  Home,
  Info,
  Landmark,
  LogIn,
  Menu,
  Search,
  ShieldCheck,
  UserCheck,
  X,
} from "lucide-react";
import { NAV_COPY, type LangCode } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";

interface PublicNavbarProps {
  activePath?: "home" | "submit" | "track" | "help" | "departments" | "login";
  lang?: LangCode;
  onChangeLang?: (code: LangCode) => void;
}

const LANG_OPTIONS: Array<{ code: LangCode; label: string; shortLabel: string }> = [
  { code: "en", label: "English", shortLabel: "EN" },
  { code: "hi", label: "हिंदी", shortLabel: "हिं" },
  { code: "mr", label: "मराठी", shortLabel: "मर" },
];

export function PublicNavbar({ activePath = "home", lang, onChangeLang }: PublicNavbarProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [portalLang, setPortalLang] = usePortalLang();

  const currentLang = lang ?? portalLang;
  const navT = NAV_COPY[currentLang];

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  function handleSelectLang(code: LangCode) {
    setPortalLang(code);
    if (onChangeLang) {
      onChangeLang(code);
    }
  }

  const navLinks = [
    { href: "/", label: navT.home, id: "home", icon: Home },
    { href: "/citizen?tab=help", label: navT.howItWorks, id: "help", icon: HelpCircle },
    { href: "/departments", label: navT.departments, id: "departments", icon: Building2 },
    { href: "/citizen?tab=track", label: navT.track, id: "track", icon: Search },
    { href: "/#about-us", label: navT.aboutUs, id: "about", icon: Info },
  ] as const;

  return (
    <header
      className={`sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-[#E2E8F0] transition-shadow duration-200 no-print ${
        scrolled ? "shadow-[0_4px_16px_-6px_rgba(20,43,73,0.08)]" : ""
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        {/* Brand Logo */}
        <Link
          href="/"
          className="group flex items-center gap-2.5 shrink-0 rounded-lg py-1 pr-1.5 transition-opacity hover:opacity-90"
        >
          <div className="relative w-9 h-9 rounded-lg bg-[#142B49] flex items-center justify-center shrink-0 shadow-xs">
            <Landmark className="w-4 h-4 text-white" aria-hidden="true" />
            <ShieldCheck
              className="w-3 h-3 text-[#0D9488] absolute -bottom-0.5 -right-0.5 bg-white rounded-full p-[1px]"
              aria-hidden="true"
            />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-heading font-bold text-[15px] tracking-tight leading-none text-[#142B49]">
                {navT.brand}
              </span>
              <span className="hidden xl:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-[#F0FDFA] text-[#0D9488] border border-teal-200/80">
                GovTech
              </span>
            </div>
            <div className="text-[11px] text-[#64748B] hidden sm:block mt-0.5 font-normal truncate max-w-[200px]">
              {navT.subtitle}
            </div>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden lg:flex items-center gap-1" aria-label="Primary navigation">
          {navLinks.map((item) => {
            const isActive = activePath === item.id;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`relative h-9 px-3 rounded-lg text-[13px] font-medium whitespace-nowrap transition-colors duration-150 inline-flex items-center gap-1.5 ${
                  isActive
                    ? "bg-[#F1F5F9] text-[#142B49] font-semibold"
                    : "text-[#475569] hover:text-[#142B49] hover:bg-[#F8FAFC]"
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isActive ? "text-[#2563EB]" : "text-[#64748B]"
                  }`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
                {isActive && (
                  <span
                    className="absolute bottom-0 left-2.5 right-2.5 h-[2px] rounded-full bg-[#2563EB]"
                    aria-hidden="true"
                  />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Right Controls: Language + Citizen / Staff Login */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            className="h-9 inline-flex items-center rounded-lg bg-[#F8FAFC] p-0.5 border border-[#E2E8F0]"
            role="group"
            aria-label="Language selector"
          >
            <Globe className="w-3.5 h-3.5 text-[#0D9488] ml-2 mr-1 hidden sm:block shrink-0" aria-hidden="true" />
            {LANG_OPTIONS.map((opt) => {
              const selected = currentLang === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSelectLang(opt.code)}
                  className={`h-7.5 px-2 sm:px-2.5 rounded-md text-xs font-medium transition-all cursor-pointer whitespace-nowrap ${
                    selected
                      ? "bg-white text-[#142B49] font-semibold shadow-xs border border-[#E2E8F0]"
                      : "text-[#64748B] hover:text-[#142B49]"
                  }`}
                >
                  <span className="sm:hidden">{opt.shortLabel}</span>
                  <span className="hidden sm:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <Link
            href="/citizen?tab=submit"
            className={`hidden md:inline-flex h-9 items-center gap-1.5 px-3 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap border ${
              activePath === "submit"
                ? "bg-[#0D9488] text-white border-[#0D9488]"
                : "bg-white hover:bg-[#F8FAFC] text-[#142B49] border-[#E2E8F0] hover:border-[#CBD5E1]"
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 text-[#0D9488] shrink-0" aria-hidden="true" />
            <span>{navT.citizenLogin}</span>
          </Link>

          <Link
            href="/login"
            className={`hidden sm:inline-flex h-9 items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              activePath === "login"
                ? "bg-[#2563EB] text-white"
                : "bg-[#142B49] hover:bg-[#1D3B63] text-white"
            }`}
          >
            <LogIn className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>{navT.staffLogin}</span>
          </Link>

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="public-mobile-menu"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            className="lg:hidden h-9 w-9 inline-flex items-center justify-center rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#142B49] border border-[#E2E8F0] transition-colors cursor-pointer"
          >
            {menuOpen ? <X className="w-4.5 h-4.5" /> : <Menu className="w-4.5 h-4.5" />}
          </button>
        </div>
      </div>

      {/* Accessible Mobile & Tablet Menu */}
      {menuOpen && (
        <nav
          id="public-mobile-menu"
          aria-label="Mobile navigation"
          className="lg:hidden bg-white border-t border-[#E2E8F0] px-4 py-3 space-y-1 shadow-md animate-fade-slide-up"
        >
          {navLinks.map((item) => {
            const isActive = activePath === item.id;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
                className={`flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-[#F1F5F9] text-[#142B49] font-semibold"
                    : "text-[#172B4D] hover:bg-[#F8FAFC]"
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon
                    className={`w-4 h-4 ${isActive ? "text-[#2563EB]" : "text-[#64748B]"}`}
                    aria-hidden="true"
                  />
                  <span>{item.label}</span>
                </span>
                {isActive && (
                  <span className="text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-[#2563EB] text-white">
                    {navT.active}
                  </span>
                )}
              </Link>
            );
          })}

          <div className="pt-2.5 border-t border-[#E2E8F0] grid grid-cols-2 gap-2">
            <Link
              href="/citizen?tab=submit"
              onClick={() => setMenuOpen(false)}
              className="h-10 flex items-center justify-center gap-1.5 px-3 rounded-lg bg-[#0D9488] text-white text-xs font-semibold"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{navT.submit}</span>
            </Link>
            <Link
              href="/login"
              onClick={() => setMenuOpen(false)}
              className="h-10 flex items-center justify-center gap-1.5 px-3 rounded-lg bg-[#142B49] text-white text-xs font-semibold"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{navT.staffLogin}</span>
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
}
