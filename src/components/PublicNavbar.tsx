"use client";

import React, { useState } from "react";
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
  const [portalLang, setPortalLang] = usePortalLang();

  const currentLang = lang ?? portalLang;
  const navT = NAV_COPY[currentLang];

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
    <header className="sticky top-0 z-40 bg-[#142B4A]/95 backdrop-blur-md text-white border-b border-slate-700/60 shadow-sm no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        {/* Brand Logo */}
        <Link
          href="/"
          className="group flex items-center gap-3 shrink-0 rounded-lg py-1 pr-2 transition-opacity hover:opacity-95"
        >
          <div className="relative w-9 h-9 rounded-md bg-gradient-to-br from-[#2563EB] to-[#0D9488] p-[1px] shadow-sm transition-transform duration-200 group-hover:scale-[1.03]">
            <div className="w-full h-full rounded-md bg-[#0B192C] flex items-center justify-center relative overflow-hidden">
              <Landmark className="w-4 h-4 text-white" aria-hidden="true" />
              <ShieldCheck
                className="w-3 h-3 text-[#0D9488] absolute bottom-0.5 right-0.5 bg-[#0B192C] rounded-full"
                aria-hidden="true"
              />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-base tracking-tight leading-none text-white">
                {navT.brand}
              </span>
              <span className="hidden 2xl:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-[#2563EB]/25 text-blue-200 border border-blue-400/30">
                GovTech
              </span>
            </div>
            <div className="text-[11px] text-slate-300 hidden 2xl:block mt-0.5 font-medium">
              {navT.subtitle}
            </div>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden lg:flex items-center gap-0.5" aria-label="Primary navigation">
          {navLinks.map((item) => {
            const isActive = activePath === item.id;
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all duration-150 inline-flex items-center gap-1.5 ${
                  isActive
                    ? "bg-white text-[#142B4A] shadow-xs"
                    : "text-slate-200 hover:text-white hover:bg-white/10"
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isActive ? "text-[#2563EB]" : "text-slate-300"
                  }`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Right Controls: Language + Citizen / Login */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div
            className="inline-flex items-center rounded-lg bg-[#0B192C] p-0.5 border border-slate-700"
            role="group"
            aria-label="Language selector"
          >
            <Globe className="w-3.5 h-3.5 text-[#0D9488] ml-1.5 mr-1 hidden sm:block" aria-hidden="true" />
            {LANG_OPTIONS.map((opt) => {
              const selected = currentLang === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSelectLang(opt.code)}
                  className={`px-2 sm:px-2.5 py-1 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                    selected
                      ? "bg-white text-[#142B4A] shadow-xs"
                      : "text-slate-300 hover:text-white hover:bg-white/10"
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
            className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              activePath === "submit"
                ? "bg-[#0D9488] text-white"
                : "bg-white/10 hover:bg-white/20 text-white border border-white/15"
            }`}
          >
            <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{navT.citizenLogin}</span>
          </Link>

          <Link
            href="/login"
            className={`hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
              activePath === "login"
                ? "bg-white text-[#142B4A]"
                : "bg-[#2563EB] hover:bg-[#1D4ED8] text-white shadow-xs"
            }`}
          >
            <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{navT.staffLogin}</span>
          </Link>

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="public-mobile-menu"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            className="lg:hidden p-2 rounded-lg bg-[#0B192C] hover:bg-[#1D3B63] text-white border border-slate-700 transition-colors cursor-pointer"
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
          className="lg:hidden bg-[#0B192C] border-t border-slate-800 px-4 py-3 space-y-1.5 animate-fade-slide-up"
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
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-lg text-sm font-semibold transition-colors ${
                  isActive
                    ? "bg-white text-[#142B4A]"
                    : "text-slate-200 hover:bg-[#142B4A]"
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {isActive && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-blue-50 text-[#2563EB]">
                    {navT.active}
                  </span>
                )}
              </Link>
            );
          })}

          <div className="pt-2 border-t border-slate-800 grid grid-cols-2 gap-2">
            <Link
              href="/citizen?tab=submit"
              onClick={() => setMenuOpen(false)}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#0D9488] text-white text-xs font-semibold"
            >
              <FileText className="w-3.5 h-3.5" />
              <span>{navT.submit}</span>
            </Link>
            <Link
              href="/login"
              onClick={() => setMenuOpen(false)}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-lg bg-[#2563EB] text-white text-xs font-semibold"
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
