"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  Building2,
  FileText,
  Globe,
  HelpCircle,
  Home,
  Info,
  LogIn,
  Menu,
  Search,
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
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md text-[#17212B] border-b border-[#E1E6EB] no-print">
      {/* 4px Primary Navy Top Accent Bar */}
      <div className="h-[4px] w-full bg-[#173B5E]" aria-hidden="true" />

      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 h-[64px] flex items-center justify-between gap-3">
        {/* Left: Official SamadhanSetu Brand Logo */}
        <Link
          href="/"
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

        {/* Right Controls: Language + Citizen Portal + Staff Login */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            className="inline-flex items-center rounded-full bg-[#F2F4F6] p-0.5 border border-[#E1E6EB]"
            role="group"
            aria-label="Language selector"
          >
            <Globe className="w-3.5 h-3.5 text-[#173B5E] ml-2 mr-1 hidden sm:block" aria-hidden="true" />
            {LANG_OPTIONS.map((opt) => {
              const selected = currentLang === opt.code;
              return (
                <button
                  key={opt.code}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => handleSelectLang(opt.code)}
                  className={`px-2 sm:px-2.5 py-1 rounded-full text-xs font-medium transition-all cursor-pointer ${
                    selected
                      ? "bg-white text-[#173B5E] font-semibold shadow-2xs border border-[#D1D9E0]"
                      : "text-[#45515C] hover:text-[#17212B]"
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
            className={`hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[8px] text-[13px] font-medium transition-colors whitespace-nowrap border ${
              activePath === "submit"
                ? "bg-[#EAF0F6] text-[#173B5E] border-[#173B5E]/30"
                : "bg-white hover:bg-[#F2F4F6] text-[#17212B] border-[#D1D9E0]"
            }`}
          >
            <UserCheck className="w-3.5 h-3.5 text-[#173B5E]" aria-hidden="true" />
            <span>{navT.citizenLogin}</span>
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

          <div className="pt-2 border-t border-[#E1E6EB] grid grid-cols-2 gap-2">
            <Link
              href="/citizen?tab=submit"
              onClick={() => setMenuOpen(false)}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-[8px] bg-white border border-[#D1D9E0] text-[#17212B] text-xs font-semibold"
            >
              <FileText className="w-3.5 h-3.5 text-[#173B5E]" />
              <span>{navT.submit}</span>
            </Link>
            <Link
              href="/login"
              onClick={() => setMenuOpen(false)}
              className="flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-[8px] bg-[#D96B2B] text-white text-xs font-semibold"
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
