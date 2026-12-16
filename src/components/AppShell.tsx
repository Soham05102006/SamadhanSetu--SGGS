"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ClipboardList,
  ExternalLink,
  Layers,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPin,
  Menu,
  ShieldAlert,
  UserCheck,
  X,
} from "lucide-react";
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

function NavIcon({ id }: { id: StaffNavSection }) {
  switch (id) {
    case "dashboard":
      return <LayoutDashboard className="w-4 h-4 shrink-0" />;
    case "queue":
      return <ClipboardList className="w-4 h-4 shrink-0" />;
    case "map":
      return <MapPin className="w-4 h-4 shrink-0" />;
    case "comms":
      return <Mail className="w-4 h-4 shrink-0" />;
    case "quarantine":
      return <AlertTriangle className="w-4 h-4 shrink-0" />;
    case "directory":
      return <Layers className="w-4 h-4 shrink-0" />;
    case "admin":
      return <ShieldAlert className="w-4 h-4 shrink-0" />;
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
  const allowedNav = getAllowedNavForRole(session.role);

  const renderSidebarBody = (onItemClick?: () => void) => (
    <div className="flex flex-col justify-between h-full">
      <div className="p-5 space-y-5 overflow-y-auto flex-1">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#236145] border border-[#a3d1ba]/40 flex items-center justify-center font-bold text-lg text-[#e8f5ee]">
            S
          </div>
          <div>
            <div className="font-bold text-base leading-tight text-white">SamadhanSetu</div>
            <div className="text-[11px] text-[#cde4d8]">Staff Workbench</div>
          </div>
        </Link>

        {/* Quick Demo Account Switcher */}
        <div className="bg-[#0d2b1d] rounded-xl p-3 border border-[#236145] space-y-2">
          <label
            htmlFor="shell-demo-account"
            className="text-[11px] uppercase tracking-wider font-semibold text-[#a3d1ba] flex items-center gap-1.5"
          >
            <UserCheck className="w-3.5 h-3.5" />
            Demo Account (RBAC)
          </label>
          <select
            id="shell-demo-account"
            value={session.userId ?? ""}
            onChange={(e) => {
              onSwitchAccount(e.target.value);
              onItemClick?.();
            }}
            className="w-full rounded-lg bg-[#143d2b] border border-[#236145] px-2.5 py-1.5 text-xs font-semibold text-white"
          >
            {accounts
              .filter((a) => a.role !== "CITIZEN")
              .map((acc) => (
                <option key={acc.user_id} value={acc.user_id}>
                  {acc.full_name}
                </option>
              ))}
          </select>
          <div className="text-[10px] text-[#a3d1ba]">
            Synthetic demo auth; enforced server-side.
          </div>
        </div>

        {/* Role-Appropriate Navigation */}
        <nav className="space-y-1" aria-label="Staff navigation">
          {allowedNav.map((item) => {
            const active = activeNav === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onSelectNav(item.id);
                  onItemClick?.();
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold transition ${
                  active
                    ? "bg-[#e8f5ee] text-[#143d2b]"
                    : "text-[#e8f5ee] hover:bg-[#1b4d36]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <NavIcon id={item.id} />
                  {item.label}
                </span>
                {item.id === "quarantine" && typeof quarantinedCount === "number" && (
                  <span className="text-xs px-2 py-0.5 rounded-full bg-rose-700 text-white">
                    {quarantinedCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      <div className="p-4 border-t border-[#236145] space-y-2 shrink-0 bg-[#0d2b1d]">
        {session.role === "ADMIN" && (
          <Link
            href="/admin"
            className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-xl bg-[#e8f5ee] hover:bg-white text-xs font-bold text-[#143d2b] transition"
          >
            Admin Command Center
            <ExternalLink className="w-3.5 h-3.5" />
          </Link>
        )}
        <Link
          href="/login"
          className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-xs font-semibold text-[#e8f5ee] border border-[#236145] transition"
        >
          <LogOut className="w-3.5 h-3.5" />
          Switch Account / Login
        </Link>
        <Link
          href="/departments"
          className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-xs font-semibold text-[#e8f5ee] border border-[#236145] transition"
        >
          20 Dept Pages
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
        <Link
          href="/citizen"
          className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-xl bg-[#236145] hover:bg-[#2d7856] text-xs font-semibold text-white transition"
        >
          Citizen Portal
          <ExternalLink className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  );

  // Unauthorized fallback if a Citizen session reaches /staff
  if (session.role === "CITIZEN") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#f4f9f6] p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-[#cde4d8] p-6 shadow-sm text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-amber-700 mx-auto" />
          <h1 className="text-lg font-bold text-[#102a1e]">Staff Sign-In Required</h1>
          <p className="text-sm text-[#2f4f3f]">
            You are currently signed in as a Citizen. Please select a Department Officer, Category Grievance Officer, or Admin demo account to access the Staff Workbench.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <Link
              href="/login"
              className="px-4 py-2 rounded-xl bg-[#143d2b] text-white text-xs font-semibold hover:bg-[#1b4d36]"
            >
              Go to Demo Sign-In
            </Link>
            <Link
              href="/citizen"
              className="px-4 py-2 rounded-xl bg-[#f4f9f6] border border-[#cde4d8] text-[#143d2b] text-xs font-semibold"
            >
              Return to Citizen Portal
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#f4f9f6]">
      {/* Desktop Left Sidebar */}
      <aside className="hidden lg:block lg:w-68 bg-[#143d2b] text-white shrink-0 lg:sticky lg:top-0 lg:h-screen">
        {renderSidebarBody()}
      </aside>

      {/* Mobile Header + Drawer */}
      <div className="lg:hidden bg-[#143d2b] text-white px-4 py-3 flex items-center justify-between gap-3 sticky top-0 z-40">
        <Link href="/" className="flex items-center gap-2">
          <div className="w-8 h-8 rounded-lg bg-[#236145] border border-[#a3d1ba]/40 flex items-center justify-center font-bold text-base text-[#e8f5ee]">
            S
          </div>
          <div>
            <div className="font-bold text-sm leading-tight">SamadhanSetu</div>
            <div className="text-[11px] text-[#cde4d8]">
              {ROLE_LABELS[session.role] ?? session.role}
            </div>
          </div>
        </Link>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          aria-expanded={mobileMenuOpen}
          aria-label={mobileMenuOpen ? "Close staff menu" : "Open staff menu"}
          className="p-2 rounded-lg bg-[#1b4d36] hover:bg-[#236145]"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {mobileMenuOpen && (
        <div className="lg:hidden bg-[#143d2b] text-white border-t border-[#236145]">
          {renderSidebarBody(() => setMobileMenuOpen(false))}
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {session.isSupervisory && (
          <div className="bg-amber-100 border-b border-amber-300 px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-950">
            <div className="flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-amber-800 shrink-0" />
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
              className="h-8 px-3 rounded-lg bg-[#143d2b] text-white font-semibold hover:bg-[#1b4d36]"
            >
              Return to Admin
            </button>
          </div>
        )}
        {/* Top Bar */}
        <header className="bg-white border-b border-[#cde4d8] px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-lg sm:text-xl font-bold text-[#102a1e]">{title}</h1>
            {subtitle && <p className="text-xs text-[#527061] mt-0.5">{subtitle}</p>}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 rounded-full bg-[#e8f5ee] text-[#143d2b] border border-[#cde4d8] font-semibold">
              {ROLE_LABELS[session.role] ?? session.role}
            </span>
            {session.departmentIds && session.departmentIds.length > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-[#f4f9f6] text-[#2f4f3f] border border-[#cde4d8]">
                Dept: {session.departmentIds.join(", ")}
              </span>
            )}
            {session.categoryIds && session.categoryIds.length > 0 && (
              <span className="px-2.5 py-1 rounded-full bg-[#f4f9f6] text-[#2f4f3f] border border-[#cde4d8]">
                Categories: {session.categoryIds.length}
              </span>
            )}
            <Link
              href="/login"
              className="px-3 py-1 rounded-lg border border-[#cde4d8] bg-white text-[#143d2b] font-semibold hover:bg-[#f4f9f6]"
            >
              Switch Role
            </Link>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 space-y-5">
          {loading ? (
            <div className="bg-white rounded-2xl border border-[#cde4d8] p-8 text-center text-sm text-[#527061]">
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
