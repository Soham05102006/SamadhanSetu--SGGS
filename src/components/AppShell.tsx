"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  Landmark,
  Layers,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPin,
  Menu,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserCircle2,
  X,
} from "lucide-react";
import { ProfileNavAvatar } from "@/components/profile/ProfileNavAvatar";
import { getAllowedNavForRole, type StaffNavSection } from "@/lib/navigation";
import type { SessionContext, UserAccountRecord } from "@/lib/types";

interface AppShellProps {
  title: string;
  subtitle?: string;
  session: SessionContext;
  accounts: UserAccountRecord[];
  activeNav: StaffNavSection;
  quarantinedCount?: number;
  loading?: boolean;
  onSelectNav: (nav: StaffNavSection) => void;
  onSwitchAccount: (userId: string) => void;
  children: React.ReactNode;
}

const ROLE_LABELS: Record<string, string> = {
  CITIZEN: "Citizen",
  DEPT_OFFICER: "Department Officer",
  CATEGORY_OFFICER: "Category Grievance Officer",
  ADMIN: "Admin",
};

function NavIcon({ id, active }: { id: StaffNavSection; active: boolean }) {
  const cls = `w-4 h-4 shrink-0 ${active ? "text-white" : "text-[#5EEAD4]"}`;
  switch (id) {
    case "dashboard":
      return <LayoutDashboard className={cls} />;
    case "queue":
      return <ClipboardList className={cls} />;
    case "map":
      return <MapPin className={cls} />;
    case "comms":
      return <Mail className={cls} />;
    case "quarantine":
      return <AlertTriangle className={cls} />;
    case "directory":
      return <Layers className={cls} />;
    case "admin":
      return <ShieldAlert className={cls} />;
    case "profile":
      return <UserCircle2 className={cls} />;
  }
}

export function AppShell({
  title,
  subtitle,
  session,
  accounts,
  activeNav,
  quarantinedCount,
  loading = false,
  onSelectNav,
  onSwitchAccount,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const allowedNav = getAllowedNavForRole(session.role);

  const renderSidebarBody = (onItemClick?: () => void, isCompact = false) => (
    <div className="flex flex-col justify-between h-full">
      <div className="p-4 space-y-5 overflow-y-auto flex-1">
        <div className="flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2.5 min-w-0 group">
            <div className="w-9 h-9 rounded-xl bg-[#2563EB] border border-blue-400/40 flex items-center justify-center shrink-0 relative shadow-xs">
              <Landmark className="w-4 h-4 text-white" aria-hidden="true" />
              <ShieldCheck
                className="w-2.5 h-2.5 text-[#0D9488] absolute bottom-0.5 right-0.5 bg-[#0F213A] rounded-full"
                aria-hidden="true"
              />
            </div>
            {!isCompact && (
              <div className="min-w-0">
                <div className="font-bold text-sm leading-tight text-white truncate">
                  SamadhanSetu
                </div>
                <div className="text-[11px] font-medium text-[#5EEAD4] truncate">
                  Staff Workbench
                </div>
              </div>
            )}
          </Link>

          {!onItemClick && (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer shrink-0"
            >
              {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          )}
        </div>

        {/* Quick Demo Account Switcher */}
        {!isCompact && (
          <div className="bg-[#0F213A] rounded-xl p-3 border border-white/10 space-y-2">
            <label
              htmlFor="shell-demo-account"
              className="text-[10px] uppercase tracking-wider font-semibold text-slate-300 flex items-center gap-1.5"
            >
              <UserCheck className="w-3.5 h-3.5 text-[#0D9488]" />
              Demo Account (RBAC)
            </label>
            <select
              id="shell-demo-account"
              value={session.userId ?? ""}
              onChange={(e) => {
                onSwitchAccount(e.target.value);
                onItemClick?.();
              }}
              className="w-full rounded-lg bg-[#142B49] border border-white/15 px-2.5 py-1.5 text-xs font-semibold text-white focus:outline-none focus:border-[#2563EB]"
            >
              {accounts
                .filter((a) => a.role !== "CITIZEN")
                .map((acc) => (
                  <option key={acc.user_id} value={acc.user_id}>
                    {acc.full_name}
                  </option>
                ))}
            </select>
            <div className="text-[10px] text-slate-400">
              Synthetic demo auth; enforced server-side.
            </div>
          </div>
        )}

        {/* Role-Appropriate Navigation */}
        <nav className="space-y-1" aria-label="Staff navigation">
          {allowedNav.map((item) => {
            const active = activeNav === item.id;
            const classes = `w-full flex items-center ${isCompact ? "justify-center" : "justify-between"} px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              active
                ? "bg-[#2563EB] text-white shadow-xs ring-1 ring-blue-400/40"
                : "text-slate-200 hover:bg-white/10 hover:text-white"
            }`;

            if (item.id === "profile") {
              return (
                <Link
                  key={item.id}
                  href="/profile"
                  title={isCompact ? item.label : undefined}
                  aria-current={active ? "page" : undefined}
                  onClick={() => onItemClick?.()}
                  className={classes}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <NavIcon id={item.id} active={active} />
                    {!isCompact && <span className="truncate">{item.label}</span>}
                  </span>
                </Link>
              );
            }

            return (
              <button
                key={item.id}
                type="button"
                title={isCompact ? item.label : undefined}
                onClick={() => {
                  onSelectNav(item.id);
                  onItemClick?.();
                }}
                className={classes}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <NavIcon id={item.id} active={active} />
                  {!isCompact && <span className="truncate">{item.label}</span>}
                </span>
                {!isCompact && item.id === "quarantine" && typeof quarantinedCount === "number" && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-600 text-white font-bold">
                    {quarantinedCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-3.5 border-t border-white/10 space-y-2 shrink-0 bg-[#0F213A]">
        {!isCompact ? (
          <>
            {session.role === "ADMIN" && (
              <Link
                href="/admin"
                className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-xl bg-white hover:bg-[#F8FAFC] text-xs font-bold text-[#142B49] transition"
              >
                Admin Command Center
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            )}
            <Link
              href="/login"
              className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-xl bg-[#142B49] hover:bg-[#1D3B63] text-xs font-semibold text-slate-200 border border-white/10 transition"
            >
              <LogOut className="w-3.5 h-3.5 text-[#5EEAD4]" />
              Switch Account / Logout
            </Link>
            <div className="grid grid-cols-2 gap-1.5">
              <Link
                href="/departments"
                className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-medium text-slate-200 border border-white/10 transition"
              >
                Departments
              </Link>
              <Link
                href="/citizen"
                className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-[#0D9488]/20 hover:bg-[#0D9488]/30 text-[11px] font-semibold text-teal-200 border border-[#0D9488]/35 transition"
              >
                Citizen View
              </Link>
            </div>
          </>
        ) : (
          <Link
            href="/login"
            title="Switch Account / Logout"
            className="flex items-center justify-center w-full py-2 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-slate-200"
          >
            <LogOut className="w-4 h-4" />
          </Link>
        )}
      </div>
    </div>
  );

  if (session.role === "CITIZEN") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-[#E2E8F0] p-6 shadow-sm text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="text-lg font-bold text-[#172B4D]">Staff Sign-In Required</h1>
          <p className="text-sm text-[#64748B]">
            You are currently signed in as a Citizen. Please select a Department Officer, Category Grievance Officer, or Admin demo account to access the Staff Workbench.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <Link
              href="/login"
              className="px-4 py-2 rounded-xl bg-[#142B49] text-white text-xs font-semibold hover:bg-[#2563EB] transition"
            >
              Go to Demo Sign-In
            </Link>
            <Link
              href="/citizen"
              className="px-4 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#142B49] text-xs font-semibold"
            >
              Return to Citizen Portal
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F8FAFC] text-[#172B4D]">
      {/* Desktop Left Sidebar */}
      <aside
        className={`hidden lg:block bg-[#142B49] text-white shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-[#0F213A] transition-all duration-200 ${
          collapsed ? "lg:w-20" : "lg:w-68"
        }`}
      >
        {renderSidebarBody(undefined, collapsed)}
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="lg:hidden bg-[#142B49] text-white px-4 py-3 flex items-center justify-between gap-3 sticky top-0 z-40 border-b border-[#0F213A]">
        <Link href="/" className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-xl bg-[#2563EB] flex items-center justify-center">
            <Landmark className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="font-bold text-sm leading-tight">SamadhanSetu</div>
            <div className="text-[11px] text-[#5EEAD4]">
              {ROLE_LABELS[session.role] ?? session.role}
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-expanded={mobileMenuOpen}
          aria-label={mobileMenuOpen ? "Close staff menu" : "Open staff menu"}
          className="p-2 rounded-xl bg-[#0F213A] hover:bg-[#1D3B63]"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#142B49] text-white border-b border-[#0F213A]">
          {renderSidebarBody(() => setMobileMenuOpen(false), false)}
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {session.isSupervisory && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong>Admin Supervisory Mode (Read-Only)</strong> — Viewing{" "}
                <strong>{session.actorName}</strong> ({ROLE_LABELS[session.role] ?? session.role}). Initiated by{" "}
                {session.supervisoryAdminName ?? "Admin"} (logged).
              </span>
            </div>
            <button
              type="button"
              onClick={async () => {
                await fetch("/api/session", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ action: "EXIT_SUPERVISORY" }),
                });
                window.location.href = "/admin";
              }}
              className="h-8 px-3 rounded-lg bg-[#142B49] text-white font-semibold hover:bg-[#2563EB] cursor-pointer"
            >
              Return to Admin
            </button>
          </div>
        )}

        {/* Top Bar */}
        <header className="bg-white border-b border-[#E2E8F0] px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-[11px] font-medium text-[#64748B]">
              Staff Portal / <span className="text-[#142B49] font-semibold">{title}</span>
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-[#142B49] leading-tight">{title}</h1>
            {subtitle && <p className="text-xs text-[#64748B] mt-0.5">{subtitle}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-lg bg-[#EFF6FF] text-[#142B49] border border-blue-200/80 font-semibold">
              {ROLE_LABELS[session.role] ?? session.role}
            </span>
            {session.departmentIds && session.departmentIds.length > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-[#F8FAFC] text-[#334155] border border-[#E2E8F0] font-mono">
                Dept: {session.departmentIds.join(", ")}
              </span>
            )}
            {session.categoryIds && session.categoryIds.length > 0 && (
              <span className="px-2.5 py-1 rounded-lg bg-[#F0FDFA] text-[#0D9488] border border-[#0D9488]/25 font-semibold">
                Categories: {session.categoryIds.length}
              </span>
            )}
            <Link
              href="/profile"
              aria-label="Open My Profile"
              title="My Profile"
              className={`rounded-full inline-flex items-center justify-center shrink-0 transition-all ring-2 ${
                activeNav === "profile"
                  ? "ring-[#2563EB]"
                  : "ring-[#E2E8F0] hover:ring-[#2563EB]/60"
              }`}
            >
              <ProfileNavAvatar
                userId={session.userId}
                name={session.actorName}
                alt={`${session.actorName} profile picture`}
                className="w-8 h-8"
              />
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 space-y-5">
          {loading ? (
            <div className="bg-white rounded-2xl border border-[#E2E8F0] p-8 text-center text-sm text-[#64748B]">
              Loading workspace...
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
