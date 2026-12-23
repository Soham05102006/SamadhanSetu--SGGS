"use client";

import React, { useEffect, useRef } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  BookOpen,
  ChevronRight,
  HelpCircle,
  Home,
  Info,
  LayoutDashboard,
  LogIn,
  LogOut,
  Search,
  User,
  UserPlus,
  X,
} from "lucide-react";
import { ThemeToggle } from "@/components/ui/ThemeToggle";
import { NAV_COPY, type LangCode } from "@/lib/i18n";
import type { SessionContext } from "@/lib/types";

export type NavActivePath =
  | "home"
  | "submit"
  | "track"
  | "help"
  | "about"
  | "departments"
  | "login"
  | "signup"
  | "profile";

interface MobileNavDrawerProps {
  open: boolean;
  onClose: () => void;
  activePath: NavActivePath;
  lang: LangCode;
  onChangeLang: (code: LangCode) => void;
  session: SessionContext;
  onLogout: (redirectTo: string) => void;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
}

const DRAWER_COPY: Record<
  LangCode,
  {
    mainMenu: string;
    information: string;
    account: string;
    guide: string;
    faqs: string;
    register: string;
    adminConsole: string;
    staffWorkbench: string;
    portalHint: string;
  }
> = {
  en: {
    mainMenu: "Main Menu",
    information: "Information",
    account: "Account",
    guide: "Citizen Guide",
    faqs: "FAQs & Support",
    register: "Register",
    adminConsole: "Admin Console",
    staffWorkbench: "Staff Workbench",
    portalHint: "Nanded District Civic Portal",
  },
  hi: {
    mainMenu: "मुख्य मेनू",
    information: "जानकारी",
    account: "खाता",
    guide: "नागरिक मार्गदर्शिका",
    faqs: "सामान्य प्रश्न व सहायता",
    register: "पंजीकरण",
    adminConsole: "एडमिन कंसोल",
    staffWorkbench: "स्टाफ कार्यस्थल",
    portalHint: "नांदेड़ जिला नागरिक पोर्टल",
  },
  mr: {
    mainMenu: "मुख्य मेनू",
    information: "माहिती",
    account: "खाते",
    guide: "नागरिक मार्गदर्शिका",
    faqs: "नेहमीचे प्रश्न व मदत",
    register: "नोंदणी",
    adminConsole: "अ‍ॅडमिन कन्सोल",
    staffWorkbench: "स्टाफ कार्यस्थळ",
    portalHint: "नांदेड जिल्हा नागरी पोर्टल",
  },
};

interface DrawerLinkItemProps {
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  active?: boolean;
  onSelect: () => void;
}

function DrawerLinkItem({
  href,
  icon: Icon,
  label,
  active = false,
  onSelect,
}: DrawerLinkItemProps) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      onClick={onSelect}
      className={`group relative flex items-center justify-between gap-3 min-h-[44px] px-3 py-2 rounded-xl text-[14px] transition-all duration-150 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C24A18] ${
        active
          ? "bg-[#FCEEE5] text-[#C24A18] font-semibold shadow-[inset_3px_0_0_#C24A18]"
          : "text-[#2B2420] font-medium hover:bg-[#F7F1EA] hover:text-[#15110E]"
      }`}
    >
      <span className="flex items-center gap-3 min-w-0">
        <span
          className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-colors ${
            active
              ? "bg-[#C24A18] text-white shadow-2xs"
              : "bg-[#F5EFE8] text-[#5C524A] group-hover:bg-[#EFE4D8] group-hover:text-[#C24A18]"
          }`}
        >
          <Icon className="w-4 h-4" aria-hidden="true" />
        </span>
        <span className="truncate">{label}</span>
      </span>
      <ChevronRight
        className={`w-4 h-4 shrink-0 transition-transform duration-150 ${
          active
            ? "text-[#C24A18] translate-x-0.5"
            : "text-[#B5A89C] group-hover:text-[#6B615A] group-hover:translate-x-0.5"
        }`}
        aria-hidden="true"
      />
    </Link>
  );
}

export function MobileNavDrawer({
  open,
  onClose,
  activePath,
  lang,
  session,
  onLogout,
  triggerRef,
}: MobileNavDrawerProps) {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const wasOpenRef = useRef(false);

  const navT = NAV_COPY[lang];
  const dT = DRAWER_COPY[lang];

  const isAuthenticated = Boolean(session.isAuthenticated && session.userId);
  const isCitizen = isAuthenticated && session.role === "CITIZEN";
  const isStaff = isAuthenticated && session.role !== "CITIZEN";

  // Lock body scroll, handle Escape key, and manage focus cleanly
  useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";

      const focusTimer = window.setTimeout(() => {
        closeBtnRef.current?.focus();
      }, 60);

      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          e.preventDefault();
          onClose();
        }
      };

      window.addEventListener("keydown", handleKeyDown);
      return () => {
        window.clearTimeout(focusTimer);
        window.removeEventListener("keydown", handleKeyDown);
        document.body.style.overflow = prevOverflow;
      };
    }

    if (wasOpenRef.current) {
      wasOpenRef.current = false;
      triggerRef?.current?.focus();
    }
  }, [open, onClose, triggerRef]);

  return (
    <div
      className={`xl:hidden fixed inset-0 z-50 transition-[visibility] duration-300 ${
        open ? "visible" : "invisible pointer-events-none"
      }`}
      aria-hidden={!open}
    >
      {/* Dimmed + blurred backdrop */}
      <div
        onClick={onClose}
        className={`fixed inset-0 bg-[#15110E]/45 backdrop-blur-[2px] transition-opacity duration-300 ease-out ${
          open ? "opacity-100" : "opacity-0"
        }`}
        aria-hidden="true"
      />

      {/* Left-Side Slide-Out Navigation Drawer (~80% width, capped at 320px) */}
      <aside
        id="mobile-nav-drawer"
        role="dialog"
        aria-modal="true"
        aria-label="SamadhanSetu mobile navigation"
        className={`fixed inset-y-0 left-0 w-[80vw] max-w-[320px] bg-[#FFFCF8] border-r border-[#E9DDD0] shadow-[12px_0_36px_rgba(21,17,14,0.18)] flex flex-col transform transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
          open ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Top Accent Strip */}
        <div className="h-1 w-full bg-[#C24A18] shrink-0" aria-hidden="true" />

        {/* Drawer Branding Header */}
        <div className="px-4 py-3.5 border-b border-[#EFE5DA] flex items-center justify-between gap-2 bg-white shrink-0">
          <Link
            href="/"
            onClick={onClose}
            className="flex items-center gap-2.5 min-w-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C24A18]"
          >
            <Image
              src="/images/landing/samadhansetu-round-logo.png"
              alt="SamadhanSetu logo"
              width={36}
              height={36}
              className="w-9 h-9 rounded-full object-contain shrink-0"
            />
            <div className="min-w-0 leading-tight">
              <div className="flex items-center gap-1.5">
                <span className="text-[15px] font-bold text-[#15110E] truncate">
                  {navT.brand}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-[#F7E3D3] text-[#A63D12] text-[9px] font-bold uppercase tracking-wider shrink-0">
                  GOV
                </span>
              </div>
              <span className="block text-[11px] text-[#6B615A] truncate mt-0.5">
                {dT.portalHint}
              </span>
            </div>
          </Link>

          <button
            ref={closeBtnRef}
            type="button"
            onClick={onClose}
            aria-label="Close navigation drawer"
            className="w-9 h-9 rounded-xl border border-[#E9DDD0] bg-[#FDF8F3] hover:bg-[#FCEEE5] hover:border-[#C24A18] text-[#2B2420] hover:text-[#C24A18] inline-flex items-center justify-center transition-colors shrink-0 cursor-pointer"
          >
            <X className="w-4.5 h-4.5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Categorized Navigation Body */}
        <nav
          aria-label="Mobile navigation menu"
          className="flex-1 overflow-y-auto px-3 py-4 space-y-5 overscroll-contain"
        >
          {/* MAIN MENU */}
          <div className="space-y-1">
            <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.09em] text-[#8C7E73]">
              {dT.mainMenu}
            </div>
            <DrawerLinkItem
              href="/"
              icon={Home}
              label={navT.home}
              active={activePath === "home"}
              onSelect={onClose}
            />
            <DrawerLinkItem
              href="/citizen?tab=help"
              icon={HelpCircle}
              label={navT.howItWorks}
              active={activePath === "help"}
              onSelect={onClose}
            />
            {isCitizen && (
              <DrawerLinkItem
                href="/citizen?tab=track"
                icon={Search}
                label={navT.track}
                active={activePath === "track"}
                onSelect={onClose}
              />
            )}
            <DrawerLinkItem
              href="/about"
              icon={Info}
              label={navT.aboutUs}
              active={activePath === "about"}
              onSelect={onClose}
            />
          </div>

          {/* INFORMATION */}
          <div className="space-y-1 pt-2 border-t border-[#F0E7DC]">
            <div className="px-3 pt-2 pb-1 text-[10px] font-bold uppercase tracking-[0.09em] text-[#8C7E73]">
              {dT.information}
            </div>
            <DrawerLinkItem
              href="/citizen?tab=guide"
              icon={BookOpen}
              label={dT.guide}
              onSelect={onClose}
            />
            <DrawerLinkItem
              href="/citizen?tab=help"
              icon={HelpCircle}
              label={dT.faqs}
              active={activePath === "help"}
              onSelect={onClose}
            />
          </div>
        </nav>

        {/* Pinned Account Footer */}
        <div className="p-3.5 border-t border-[#EFE5DA] bg-[#FDF8F3] shrink-0 space-y-3">
          {/* Segmented Theme Toggle (Light / Dark) */}
          <div className="space-y-1.5">
            <div className="px-1 text-[10px] font-bold uppercase tracking-[0.09em] text-[#8C7E73]">
              Theme
            </div>
            <ThemeToggle variant="segmented" />
          </div>

          <div className="pt-2 border-t border-[#EFE5DA] space-y-2">
            <div className="px-1 text-[10px] font-bold uppercase tracking-[0.09em] text-[#8C7E73]">
              {dT.account}
            </div>

          {isCitizen ? (
            <div className="space-y-2">
              <div className="px-3 py-2 rounded-xl bg-white border border-[#E9DDD0] flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-full bg-[#FCEEE5] text-[#C24A18] flex items-center justify-center shrink-0">
                  <User className="w-4 h-4" aria-hidden="true" />
                </div>
                <div className="min-w-0 leading-tight">
                  <div className="text-xs font-bold text-[#15110E] truncate">
                    {session.actorName || navT.citizenProfile}
                  </div>
                  <div className="text-[10px] text-[#6B615A]">Citizen Account</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <Link
                  href="/citizen/profile"
                  onClick={onClose}
                  className="h-10 px-3 rounded-xl bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <User className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">Profile</span>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onLogout("/");
                  }}
                  className="h-10 px-3 rounded-xl border border-[#E5D6C6] bg-white hover:bg-rose-50 hover:border-rose-200 text-rose-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{navT.logout}</span>
                </button>
              </div>
            </div>
          ) : isStaff ? (
            <div className="space-y-2">
              <Link
                href={session.role === "ADMIN" ? "/admin" : "/staff"}
                onClick={onClose}
                className="w-full h-10 px-3 rounded-xl bg-[#173B5E] hover:bg-[#102D49] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <LayoutDashboard className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>
                  {session.role === "ADMIN" ? dT.adminConsole : dT.staffWorkbench}
                </span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onLogout("/");
                }}
                className="w-full h-10 px-3 rounded-xl border border-[#E5D6C6] bg-white hover:bg-rose-50 hover:border-rose-200 text-rose-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{navT.logout}</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <Link
                href="/login"
                onClick={onClose}
                className="h-10 px-3 rounded-xl bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shadow-[0_4px_12px_rgba(194,74,24,0.22)] transition-colors"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>{navT.staffLogin}</span>
              </Link>
              <Link
                href="/signup"
                onClick={onClose}
                className="h-10 px-3 rounded-xl border border-[#E5D6C6] bg-white hover:bg-[#F7ECDF] text-[#15110E] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5 text-[#C24A18] shrink-0" aria-hidden="true" />
                <span>{dT.register}</span>
              </Link>
            </div>
          )}
          </div>
        </div>
      </aside>
    </div>
  );
}
