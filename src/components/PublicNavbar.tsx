"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Building2,
  FileText,
  Globe,
  HelpCircle,
  Home,
  Landmark,
  LogIn,
  Menu,
  Search,
  ShieldCheck,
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
    { href: "/departments", label: navT.departments, id: "departments", icon: Building2 },
    { href: "/#how-it-works", label: navT.howItWorks, id: "help", icon: HelpCircle },
    { href: "/citizen?tab=submit", label: navT.submit, id: "submit", icon: FileText },
    { href: "/citizen?tab=track", label: navT.track, id: "track", icon: Search },
    { href: "/login", label: navT.staffLogin, id: "login", icon: LogIn },
  ] as const;

  return (
    <header className="sticky top-0 z-40 bg-[#0B3024]/95 backdrop-blur-md text-white border-b border-[#16865B]/35 shadow-sm no-print">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        {/* Brand Logo */}
        <Link
          href="/"
          className="group flex items-center gap-3 shrink-0 rounded-xl py-1 pr-2 transition-opacity hover:opacity-95"
        >
          <div className="relative w-10 h-10 rounded-xl bg-gradient-to-br from-[#D6B45B]/70 via-[#16865B] to-[#124734] p-[1px] shadow-sm transition-transform duration-200 group-hover:scale-[1.03]">
            <div className="w-full h-full rounded-[11px] bg-[#124734] flex items-center justify-center relative overflow-hidden">
              <Landmark className="w-5 h-5 text-[#F2F8F4]" aria-hidden="true" />
              <ShieldCheck
                className="w-3 h-3 text-[#D6B45B] absolute bottom-1 right-1 bg-[#124734] rounded-full"
                aria-hidden="true"
              />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-base sm:text-lg tracking-tight leading-none text-white">
                {navT.brand}
              </span>
              <span className="hidden xl:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#D6B45B]/20 text-[#D6B45B] border border-[#D6B45B]/35">
                Nanded
              </span>
            </div>
            <div className="text-[11px] text-[#F2F8F4]/75 hidden sm:block mt-0.5 font-medium">
              {navT.subtitle}
            </div>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden lg:flex items-center gap-1" aria-label="Primary navigation">
          {navLinks.map((item) => {
            const isActive = activePath === item.id;
            const isLogin = item.id === "login";
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`relative px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap transition-all duration-200 inline-flex items-center gap-1.5 ${
                  isLogin
                    ? isActive
                      ? "ml-2 bg-[#D6B45B] text-[#0B3024] shadow-sm font-bold"
                      : "ml-2 bg-[#16865B] hover:bg-[#199968] text-white border border-[#D6B45B]/40 shadow-xs hover:-translate-y-px"
                    : isActive
                      ? "bg-white text-[#124734] shadow-sm ring-1 ring-[#D6B45B]/40"
                      : "text-[#F2F8F4]/90 hover:text-white hover:bg-white/10"
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 shrink-0 ${
                    isLogin
                      ? isActive
                        ? "text-[#0B3024]"
                        : "text-[#F2F8F4]"
                      : isActive
                        ? "text-[#16865B]"
                        : "text-[#F2F8F4]/75"
                  }`}
                  aria-hidden="true"
                />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        {/* Language Selector & Mobile Trigger */}
        <div className="flex items-center gap-2">
          <div
            className="inline-flex items-center rounded-xl bg-[#072118] p-1 border border-[#16865B]/40 shadow-inner"
            role="group"
            aria-label="Language selector"
          >
            <Globe className="w-3.5 h-3.5 text-[#D6B45B] ml-1.5 mr-1 hidden sm:block" aria-hidden="true" />
            {LANG_OPTIONS.map((opt) => {
              const selected = currentLang === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSelectLang(opt.code)}
                  className={`px-2 sm:px-2.5 py-1 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer ${
                    selected
                      ? "bg-white text-[#124734] shadow-sm"
                      : "text-[#F2F8F4]/80 hover:text-white hover:bg-white/10"
                  }`}
                >
                  <span className="sm:hidden">{opt.shortLabel}</span>
                  <span className="hidden sm:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="public-mobile-menu"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            className="lg:hidden p-2 rounded-xl bg-[#124734] hover:bg-[#16865B] text-white border border-[#D6B45B]/30 transition-colors cursor-pointer"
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
          className="lg:hidden bg-[#08251b] border-t border-[#16865B]/30 px-4 py-3 space-y-1.5 animate-fade-slide-up"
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
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                  isActive
                    ? "bg-white text-[#124734] shadow-sm"
                    : item.id === "login"
                      ? "bg-[#16865B]/30 text-white border border-[#D6B45B]/30 hover:bg-[#16865B]/50"
                      : "text-[#F2F8F4] hover:bg-[#124734]"
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4" aria-hidden="true" />
                  <span>{item.label}</span>
                </span>
                {isActive && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[#F2F8F4] text-[#124734]">
                    {navT.active}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>
      )}
    </header>
  );
}
