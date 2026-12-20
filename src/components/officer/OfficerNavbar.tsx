"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  ChevronDown,
  ExternalLink,
  Loader2,
  LogOut,
  Moon,
  Search,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { useOfficerTheme } from "@/components/officer/OfficerThemeContext";
import type { SessionContext } from "@/lib/types";

export interface OfficerNavbarAlertItem {
  id: string;
  label: string;
  count?: number;
  tone?: "amber" | "rose" | "blue" | "teal";
  href?: string;
  onClick?: () => void;
}

export interface OfficerNavbarActionLink {
  label: string;
  href?: string;
  onClick?: () => void;
  icon?: "settings" | "external" | "logout";
}

export interface OfficerNavbarProps {
  portalLabel: string;
  title: string;
  subtitle?: string;
  isLoadingRoute?: boolean;
  session: SessionContext;
  roleLabel: string;
  search?: {
    value: string;
    onChange: (value: string) => void;
    onSubmit: (e: React.FormEvent) => void;
    onClear?: () => void;
    placeholder?: string;
    ariaLabel?: string;
    busy?: boolean;
  };
  alertCount?: number;
  alertTitle?: string;
  alerts?: OfficerNavbarAlertItem[];
  profileLinks?: OfficerNavbarActionLink[];
  extraStatusChips?: React.ReactNode;
}

function getInitials(name: string): string {
  const clean = name.split("—")[0]?.trim() || name;
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "OF";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
}

export function OfficerNavbar({
  portalLabel,
  title,
  subtitle,
  isLoadingRoute = false,
  session,
  roleLabel,
  search,
  alertCount = 0,
  alertTitle = "Operational Alerts",
  alerts = [],
  profileLinks = [],
  extraStatusChips,
}: OfficerNavbarProps) {
  const { theme, mounted, toggleTheme } = useOfficerTheme();
  const isDark = mounted && theme === "dark";

  const [alertsOpen, setAlertsOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);

  const alertsRef = useRef<HTMLDivElement | null>(null);
  const profileRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOutsideClick = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (alertsRef.current && target && !alertsRef.current.contains(target)) {
        setAlertsOpen(false);
      }
      if (profileRef.current && target && !profileRef.current.contains(target)) {
        setProfileOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setAlertsOpen(false);
        setProfileOpen(false);
      }
    };
    document.addEventListener("click", onOutsideClick);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("click", onOutsideClick);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  const displayName = session.actorName.split("—")[0]?.trim() || session.actorName;

  return (
    <header className="sticky top-14 lg:top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-4 sm:px-5 py-2.5 lg:py-0 lg:h-[64px] flex flex-wrap lg:flex-nowrap items-center justify-between gap-2.5 sm:gap-3 shadow-2xs transition-colors">
      {/* Left: Compact Breadcrumb & Page Title */}
      <div className="min-w-0 flex-1" title={subtitle}>
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#64748B] leading-none truncate">
          <span className="truncate">{portalLabel}</span>
          <span aria-hidden="true">/</span>
          <span className="text-[#173B5E] font-semibold truncate">{title}</span>
          {isLoadingRoute && (
            <Loader2 className="w-3 h-3 animate-spin text-[#D96B2B] shrink-0 ml-1" aria-hidden="true" />
          )}
        </div>
        <h1 className="font-heading text-base sm:text-lg font-bold tracking-tight text-[#17212B] leading-snug mt-0.5 truncate">
          {title}
        </h1>
      </div>

      {/* Right: Compact Search, Bell Indicator, Theme Icon Toggle & Profile Control */}
      <div className="flex items-center gap-1.5 sm:gap-2 min-w-0 max-w-full flex-wrap sm:flex-nowrap">
        {search && (
          <form onSubmit={search.onSubmit} className="flex items-center gap-1.5 w-full sm:w-auto min-w-0">
            <div className="relative flex items-center flex-1 sm:flex-none min-w-0">
              <Search
                className="w-4 h-4 text-[#64748B] absolute left-2.5 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="text"
                aria-label={search.ariaLabel ?? "Search officer workspace"}
                value={search.value}
                onChange={(e) => search.onChange(e.target.value)}
                placeholder={search.placeholder ?? "Search ID, officer, locality..."}
                className="h-9 pl-8 pr-7 rounded-lg border border-slate-200 bg-[#F8FAFC] text-xs text-[#172033] placeholder:text-[#64748B] w-full sm:w-48 md:w-56 min-w-0 transition-colors"
              />
              {search.value && search.onClear && (
                <button
                  type="button"
                  onClick={search.onClear}
                  aria-label="Clear search"
                  className="absolute right-2 p-0.5 rounded text-[#64748B] hover:text-[#172033] cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              disabled={search.busy}
              aria-label="Run search"
              title="Search"
              className="w-9 h-9 rounded-lg bg-[#173B5E] hover:bg-[#102D49] text-white disabled:opacity-60 transition-colors cursor-pointer inline-flex items-center justify-center shrink-0"
            >
              {search.busy ? (
                <Loader2 className="w-[18px] h-[18px] animate-spin" aria-hidden="true" />
              ) : (
                <Search className="w-[18px] h-[18px]" aria-hidden="true" />
              )}
            </button>
          </form>
        )}

        {extraStatusChips}

        {/* Notification Bell with Subtle Unread Blue Dot (No Numerical Badge) */}
        {alerts.length > 0 && (
          <div ref={alertsRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setAlertsOpen((v) => !v);
                setProfileOpen(false);
              }}
              aria-expanded={alertsOpen}
              aria-haspopup="menu"
              aria-label={alertTitle}
              title={alertTitle}
              className="relative w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] hover:bg-slate-100 text-[#142B4A] transition-colors cursor-pointer shrink-0"
            >
              <Bell className="w-[18px] h-[18px]" aria-hidden="true" />
              {alertCount > 0 && (
                <span
                  className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#2563EB] ring-2 ring-white dark:ring-[#111C31]"
                  aria-hidden="true"
                />
              )}
            </button>

            {alertsOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-72 rounded-lg bg-white border border-slate-200 shadow-lg p-2 z-50 space-y-1 text-xs"
              >
                <div className="px-2.5 py-1.5 border-b border-slate-100 flex items-center justify-between">
                  <span className="font-bold text-[#142B4A]">{alertTitle}</span>
                  <span className="text-[11px] text-[#64748B] tabular-nums">{alertCount} active</span>
                </div>
                {alerts.map((item) => {
                  const pillTone =
                    item.tone === "rose"
                      ? "bg-rose-50 text-rose-800 border-rose-200"
                      : item.tone === "amber"
                        ? "bg-amber-50 text-amber-800 border-amber-200"
                        : item.tone === "teal"
                          ? "bg-teal-50 text-[#0D9488] border-teal-200"
                          : "bg-blue-50 text-[#2563EB] border-blue-200";
                  const inner = (
                    <span className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-slate-50 transition-colors text-[#172033]">
                      <span className="font-medium truncate">{item.label}</span>
                      {typeof item.count === "number" && (
                        <span
                          className={`px-2 py-0.5 rounded-[4px] border text-[10px] font-bold tabular-nums shrink-0 ${pillTone}`}
                        >
                          {item.count}
                        </span>
                      )}
                    </span>
                  );
                  if (item.href) {
                    return (
                      <Link
                        key={item.id}
                        href={item.href}
                        role="menuitem"
                        onClick={() => setAlertsOpen(false)}
                        className="block"
                      >
                        {inner}
                      </Link>
                    );
                  }
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setAlertsOpen(false);
                        item.onClick?.();
                      }}
                      className="w-full text-left cursor-pointer"
                    >
                      {inner}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Icon-Only Dark / Light Mode Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          aria-pressed={isDark}
          aria-label={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
          title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
          className="w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] hover:bg-slate-100 text-[#172033] transition-colors cursor-pointer shrink-0"
        >
          {isDark ? (
            <Sun className="w-[18px] h-[18px] text-amber-400" aria-hidden="true" />
          ) : (
            <Moon className="w-[18px] h-[18px] text-[#142B4A]" aria-hidden="true" />
          )}
        </button>

        {/* Compact Enterprise Profile Control */}
        <div ref={profileRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen((v) => !v);
              setAlertsOpen(false);
            }}
            aria-expanded={profileOpen}
            aria-haspopup="menu"
            className="h-9 inline-flex items-center gap-1.5 pl-1.5 pr-2 rounded-lg border border-slate-200 bg-[#F8FAFC] hover:bg-slate-100 text-xs transition-colors cursor-pointer max-w-[240px]"
          >
            <span className="w-6 h-6 rounded-md bg-[#173B5E] text-white font-bold text-[10px] flex items-center justify-center shrink-0">
              {getInitials(session.actorName)}
            </span>
            <span className="hidden xl:inline font-semibold text-[#17212B] max-w-[110px] truncate">
              {displayName}
            </span>
            <span className="px-1.5 py-0.5 rounded bg-[#EAF0F6] text-[#173B5E] border border-[#D1D9E0] text-[9.5px] font-bold uppercase tracking-wide shrink-0">
              {roleLabel}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-[#64748B] shrink-0" aria-hidden="true" />
          </button>

          {profileOpen && (
            <div
              role="menu"
              className="absolute right-0 mt-2 w-64 rounded-lg bg-white border border-slate-200 shadow-lg p-2 z-50 space-y-1 text-xs"
            >
              <div className="px-2.5 py-2 border-b border-slate-100 space-y-0.5">
                <div className="font-bold text-[#172033] truncate">{session.actorName}</div>
                <div className="text-[11px] text-[#64748B]">
                  {roleLabel} ({session.role})
                </div>
                {session.departmentIds && session.departmentIds.length > 0 && (
                  <div className="text-[10px] font-mono text-[#142B4A] pt-0.5">
                    Dept: {session.departmentIds.join(", ")}
                  </div>
                )}
              </div>

              {profileLinks.map((linkItem) => {
                const iconEl =
                  linkItem.icon === "settings" ? (
                    <Settings className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
                  ) : linkItem.icon === "logout" ? (
                    <LogOut className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
                  ) : (
                    <ExternalLink className="w-3.5 h-3.5 text-[#64748B]" aria-hidden="true" />
                  );
                if (linkItem.href) {
                  return (
                    <Link
                      key={linkItem.label}
                      href={linkItem.href}
                      role="menuitem"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-[#172033] hover:bg-slate-50 font-medium transition-colors"
                    >
                      {iconEl}
                      <span>{linkItem.label}</span>
                    </Link>
                  );
                }
                return (
                  <button
                    key={linkItem.label}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setProfileOpen(false);
                      linkItem.onClick?.();
                    }}
                    className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-[#172033] hover:bg-slate-50 font-medium transition-colors text-left cursor-pointer"
                  >
                    {iconEl}
                    <span>{linkItem.label}</span>
                  </button>
                );
              })}

              <Link
                href="/login"
                role="menuitem"
                onClick={() => setProfileOpen(false)}
                className="flex items-center gap-2 px-2.5 py-2 rounded-lg text-[#142B4A] hover:bg-slate-50 font-semibold transition-colors border-t border-slate-100 mt-1 pt-2"
              >
                <LogOut className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
                <span>Switch Account / Logout</span>
              </Link>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
