"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Globe, Landmark, Menu, ShieldCheck, X } from "lucide-react";
import type { LangCode } from "@/lib/i18n";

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

  const navLinks = [
    { href: "/", label: "Home", id: "home" },
    { href: "/departments", label: "Departments", id: "departments" },
    { href: "/#how-it-works", label: "How It Works", id: "help" },
    { href: "/citizen?tab=submit", label: "Submit Complaint", id: "submit" },
    { href: "/citizen?tab=track", label: "Track Complaint", id: "track" },
    { href: "/login", label: "Staff Login", id: "login" },
  ] as const;

  return (
    <header className="sticky top-0 z-40 bg-[#0f3323]/95 backdrop-blur-md text-white border-b border-emerald-900/60 shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
        {/* Brand Logo */}
        <Link
          href="/"
          className="group flex items-center gap-3 shrink-0 rounded-xl py-1 pr-2 transition-opacity hover:opacity-95"
        >
          <div className="relative w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-[#1b4d36] p-[1px] shadow-sm shadow-emerald-950/40 transition-transform duration-200 group-hover:scale-[1.03]">
            <div className="w-full h-full rounded-[11px] bg-[#143d2b] flex items-center justify-center relative overflow-hidden">
              <Landmark className="w-5 h-5 text-emerald-200" aria-hidden="true" />
              <ShieldCheck
                className="w-3 h-3 text-emerald-400 absolute bottom-1 right-1 bg-[#143d2b] rounded-full"
                aria-hidden="true"
              />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-base sm:text-lg tracking-tight leading-none text-white">
                SamadhanSetu
              </span>
              <span className="hidden lg:inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase tracking-wider bg-emerald-500/20 text-emerald-200 border border-emerald-400/25">
                Nanded
              </span>
            </div>
            <div className="text-[11px] text-emerald-200/80 hidden sm:block mt-0.5 font-medium">
              Civic Grievance Redressal Portal (Demo)
            </div>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden lg:flex items-center gap-1" aria-label="Primary navigation">
          {navLinks.map((item) => {
            const isActive = activePath === item.id;
            const isLogin = item.id === "login";
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={`relative px-3.5 py-2 rounded-xl text-xs font-semibold transition-all duration-200 ${
                  isLogin
                    ? isActive
                      ? "ml-2 bg-white text-[#143d2b] shadow-sm"
                      : "ml-2 bg-emerald-600/25 hover:bg-emerald-500/35 text-emerald-50 border border-emerald-400/30 hover:-translate-y-px"
                    : isActive
                      ? "bg-white text-[#143d2b] shadow-sm ring-1 ring-emerald-200/60"
                      : "text-emerald-100/90 hover:text-white hover:bg-white/10"
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {isActive && !isLogin && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" aria-hidden="true" />
                  )}
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>

        {/* Language Selector & Mobile Trigger */}
        <div className="flex items-center gap-2.5">
          {lang && onChangeLang && (
            <div
              className="inline-flex items-center rounded-xl bg-[#0a2318] p-1 border border-emerald-800/80 shadow-inner"
              role="group"
              aria-label="Language selector"
            >
              <Globe className="w-3.5 h-3.5 text-emerald-300/80 ml-1.5 mr-1 hidden sm:block" aria-hidden="true" />
              {LANG_OPTIONS.map((opt) => {
                const selected = lang === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => onChangeLang(opt.code)}
                    className={`px-2 sm:px-2.5 py-1 rounded-lg text-xs font-semibold transition-all duration-200 cursor-pointer ${
                      selected
                        ? "bg-white text-[#143d2b] shadow-sm"
                        : "text-emerald-100/80 hover:text-white hover:bg-white/10"
                    }`}
                  >
                    <span className="sm:hidden">{opt.shortLabel}</span>
                    <span className="hidden sm:inline">{opt.label}</span>
                  </button>
                );
              })}
            </div>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="public-mobile-menu"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            className="lg:hidden p-2 rounded-xl bg-[#1b4d36] hover:bg-[#236145] text-white border border-emerald-400/20 transition-colors cursor-pointer"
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
          className="lg:hidden bg-[#0b261a] border-t border-emerald-800/70 px-4 py-3 space-y-1.5 animate-fade-slide-up"
        >
          {navLinks.map((item) => {
            const isActive = activePath === item.id;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                onClick={() => setMenuOpen(false)}
                className={`flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition-colors ${
                  isActive
                    ? "bg-white text-[#143d2b] shadow-sm"
                    : "text-emerald-50 hover:bg-[#1b4d36]"
                }`}
              >
                <span>{item.label}</span>
                {isActive && (
                  <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-100 text-[#143d2b]">
                    Active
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
