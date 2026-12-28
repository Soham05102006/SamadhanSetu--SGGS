"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Bell,
  ChevronDown,
  ExternalLink,
  Loader2,
  LogOut,
  Settings,
} from "lucide-react";
import { ProfileNavAvatar } from "@/components/profile/ProfileNavAvatar";
import { AdaptiveMenu } from "@/components/ui/AdaptiveMenu";
import { ExpandableSearch } from "@/components/ui/ExpandableSearch";
import { performClientLogout } from "@/lib/logout-client";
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
    <header className="sticky top-14 lg:top-0 z-30 bg-white/95 backdrop-blur-md border-b border-slate-200 px-3 sm:px-5 py-2.5 lg:py-0 lg:h-[64px] flex flex-wrap lg:flex-nowrap items-center justify-between gap-2 sm:gap-3 shadow-2xs transition-colors">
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

      {/* Right: Compact Search, Bell Indicator & Profile Control */}
      <div className="flex items-center justify-end gap-1.5 sm:gap-2 w-full sm:w-auto min-w-0 max-w-full flex-wrap sm:flex-nowrap">
        {search && (
          <ExpandableSearch
            value={search.value}
            onChange={search.onChange}
            onSubmit={search.onSubmit}
            onClear={search.onClear}
            placeholder={search.placeholder}
            ariaLabel={search.ariaLabel}
            busy={search.busy}
          />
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
              className="relative w-9 h-9 inline-flex items-center justify-center rounded-lg border border-slate-200 bg-[#F8FAFC] hover:bg-slate-100 text-[#142B4A] transition-all active:scale-95 cursor-pointer shrink-0"
            >
              <Bell className="w-[18px] h-[18px]" aria-hidden="true" />
              {alertCount > 0 && (
                <span
                  className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#2563EB] ring-2 ring-white"
                  aria-hidden="true"
                />
              )}
            </button>

            <AdaptiveMenu
              open={alertsOpen}
              onClose={() => setAlertsOpen(false)}
              anchorRef={alertsRef}
              preferredAlign="right"
              className="w-[min(18rem,calc(100vw-1.5rem))] rounded-lg bg-white border border-slate-200 shadow-lg p-2 space-y-1 text-xs"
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
            </AdaptiveMenu>
          </div>
        )}

        {/* Profile Image Trigger */}
        <div ref={profileRef} className="relative">
          <button
            type="button"
            onClick={() => {
              setProfileOpen((v) => !v);
              setAlertsOpen(false);
            }}
            aria-expanded={profileOpen}
            aria-haspopup="menu"
            aria-label={`${displayName} profile menu`}
            title={`${displayName} (${roleLabel})`}
            className="w-9 h-9 rounded-full border border-slate-200 bg-[#F8FAFC] hover:ring-2 hover:ring-[#173B5E]/25 transition-all cursor-pointer flex items-center justify-center overflow-hidden shrink-0"
          >
            <ProfileNavAvatar
              userId={session.userId}
              name={session.actorName}
              alt={displayName}
              className="w-9 h-9"
              fallbackClassName="bg-[#173B5E] text-white text-xs font-bold"
            />
          </button>

          <AdaptiveMenu
            open={profileOpen}
            onClose={() => setProfileOpen(false)}
            anchorRef={profileRef}
            preferredAlign="right"
            className="w-[min(16rem,calc(100vw-1.5rem))] rounded-lg bg-white border border-slate-200 shadow-lg p-2 space-y-1 text-xs"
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

              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setProfileOpen(false);
                  void performClientLogout({ redirectTo: "/" });
                }}
                className="w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-rose-700 hover:bg-rose-50 font-semibold transition-colors border-t border-slate-100 mt-1 pt-2 text-left cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5 text-rose-600" aria-hidden="true" />
                <span>Logout</span>
              </button>
          </AdaptiveMenu>
        </div>
      </div>
    </header>
  );
}
