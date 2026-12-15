"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import type { LangCode } from "@/lib/i18n";

interface PublicNavbarProps {
  activePath?: "home" | "submit" | "track" | "help" | "departments" | "login";
  lang?: LangCode;
  onChangeLang?: (code: LangCode) => void;
}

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
    <header className="bg-[#143d2b] text-white shadow-sm sticky top-0 z-40">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2.5 shrink-0">
          <div className="w-9 h-9 rounded-lg bg-[#236145] border border-[#a3d1ba]/40 flex items-center justify-center font-bold text-lg text-[#e8f5ee]">
            S
          </div>
          <div>
            <div className="font-bold text-base sm:text-lg tracking-tight leading-tight">SamadhanSetu</div>
            <div className="text-[11px] text-[#cde4d8] hidden sm:block">Nanded District Grievance Portal (Demo)</div>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden md:flex items-center gap-1" aria-label="Primary navigation">
          {navLinks.map((item) => {
            const isActive = activePath === item.id;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-3 py-2 rounded-lg text-xs font-semibold transition ${
                  item.id === "login"
                    ? "ml-2 bg-[#236145] hover:bg-[#2d7856] text-white border border-[#a3d1ba]/30"
                    : isActive
                      ? "bg-[#e8f5ee] text-[#143d2b]"
                      : "text-[#cde4d8] hover:text-white hover:bg-[#1b4d36]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
          {lang && onChangeLang && (
            <div className="inline-flex rounded-lg bg-[#0d2b1d] p-0.5 border border-[#236145]" role="group" aria-label="Language selector">
              {(["en", "hi", "mr"] as LangCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onChangeLang(code)}
                  className={`px-2 py-1 rounded-md text-xs font-semibold transition ${
                    lang === code ? "bg-[#e8f5ee] text-[#143d2b]" : "text-[#cde4d8] hover:text-white"
                  }`}
                >
                  {code === "en" ? "EN" : code === "hi" ? "हिन्दी" : "मराठी"}
                </button>
              ))}
            </div>
          )}

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-expanded={menuOpen}
            aria-controls="public-mobile-menu"
            aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
            className="md:hidden p-2 rounded-lg bg-[#1b4d36] hover:bg-[#236145] text-white"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Accessible Mobile Menu */}
      {menuOpen && (
        <nav
          id="public-mobile-menu"
          aria-label="Mobile navigation"
          className="md:hidden bg-[#0d2b1d] border-t border-[#236145] px-4 py-3 space-y-1"
        >
          {navLinks.map((item) => {
            const isActive = activePath === item.id;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMenuOpen(false)}
                className={`block px-3 py-2.5 rounded-lg text-sm font-semibold transition ${
                  isActive ? "bg-[#e8f5ee] text-[#143d2b]" : "text-[#e8f5ee] hover:bg-[#1b4d36]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      )}
    </header>
  );
}

