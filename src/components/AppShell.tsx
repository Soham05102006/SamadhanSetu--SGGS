"use client";

import React, { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import {
  AlertTriangle,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  FileText,
  Landmark,
  Layers,
  LayoutDashboard,
  LogOut,
  Mail,
  MapPin,
  Menu,
  Monitor,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserCircle2,
  X,
} from "lucide-react";
import {
  OfficerNavbar,
  type OfficerNavbarAlertItem,
} from "@/components/officer/OfficerNavbar";
import { OfficerThemeProvider } from "@/components/officer/OfficerThemeContext";
import { getAllowedNavForRole, type StaffNavSection } from "@/lib/navigation";
import type { DepartmentRecord, SessionContext, UserAccountRecord } from "@/lib/types";

interface AppShellProps {
  title: string;
  subtitle?: string;
  session: SessionContext;
  accounts: UserAccountRecord[];
  departments?: DepartmentRecord[];
  activeNav: StaffNavSection;
  quarantinedCount?: number;
  loading?: boolean;
  search?: {
    value: string;
    onChange: (value: string) => void;
    onSubmit: (e: React.FormEvent) => void;
    onClear?: () => void;
    placeholder?: string;
    ariaLabel?: string;
  };
  alertCount?: number;
  alerts?: OfficerNavbarAlertItem[];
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
  const cls = `w-4 h-4 shrink-0 ${active ? "text-white" : "text-[#E59866]"}`;
  switch (id) {
    case "dashboard":
      return <LayoutDashboard className={cls} />;
    case "queue":
      return <ClipboardList className={cls} />;
    case "map":
      return <MapPin className={cls} />;
    case "analytics":
      return <BarChart3 className={cls} />;
    case "reports":
      return <FileText className={cls} />;
    case "team":
      return <UserCheck className={cls} />;
    case "grievance-officers":
      return <ShieldCheck className={cls} />;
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
    case "sessions":
      return <Monitor className={cls} />;
  }
}

export function AppShell({
  title,
  subtitle,
  session,
  accounts,
  departments = [],
  activeNav,
  quarantinedCount,
  loading = false,
  search,
  alertCount = 0,
  alerts = [],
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
            <div className="h-9 w-10 rounded-lg bg-white p-1 flex items-center justify-center shrink-0 shadow-xs">
              <Image
                src="/brand/samadhansetu-mark.png"
                alt="SamadhanSetu"
                width={36}
                height={24}
                className="h-6 w-auto object-contain"
              />
            </div>
            {!isCompact && (
              <div className="min-w-0">
                <div className="font-heading font-bold text-sm leading-tight text-white truncate">
                  SamadhanSetu
                </div>
                <div className="text-[11px] font-medium text-[#E59866] truncate">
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

        {/* Quick Demo Account Switcher (Admin) or Scoped Officer Card (Dept / Category Officer) */}
        {!isCompact && (
          <div className="bg-[#0B192C] rounded-xl p-3 border border-slate-700/70 space-y-2">
            {session.role === "ADMIN" ? (
              <>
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
                  className="w-full rounded-lg bg-[#142B4A] border border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-white focus:outline-none focus:border-[#2563EB]"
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
              </>
            ) : (
              <>
                <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-300 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-[#0D9488]" />
                  {session.role === "DEPT_OFFICER" ? "Active Department Officer" : "Category Grievance Officer"}
                </div>
                <div className="rounded-lg bg-[#142B4A] border border-slate-700 px-2.5 py-2 space-y-1">
                  <div className="text-xs font-bold text-white leading-snug">
                    {session.actorName.split("—")[0]?.trim() || session.actorName}
                  </div>
                  {session.departmentIds && session.departmentIds.length > 0 && (
                    <div className="text-[11px] font-semibold text-teal-300 leading-snug">
                      {session.departmentIds
                        .map((id) => {
                          const match = departments.find((d) => d.department_id === id);
                          return match ? `${id} • ${match.department_name}` : id;
                        })
                        .join(", ")}
                    </div>
                  )}
                </div>
                <div className="text-[10px] text-slate-400 leading-relaxed">
                  {session.role === "DEPT_OFFICER"
                    ? "Viewing only this department's complaints, staff & details."
                    : "Viewing only your assigned grievance categories."}
                </div>
              </>
            )}
          </div>
        )}

        {/* Role-Appropriate Navigation */}
        <nav className="space-y-1" aria-label="Staff navigation">
          {allowedNav.map((item) => {
            const active = activeNav === item.id;
            const classes = `w-full flex items-center ${isCompact ? "justify-center" : "justify-between"} px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
              active
                ? "bg-[#D96B2B] text-white shadow-xs ring-1 ring-[#E59866]/40"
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

      <div className="officer-sidebar-footer p-3.5 border-t border-slate-800 space-y-2 shrink-0 bg-[#0B192C]">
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
                href={
                  session.role === "DEPT_OFFICER" && session.departmentId
                    ? `/departments/${session.departmentId}`
                    : "/departments"
                }
                className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-[11px] font-medium text-slate-200 border border-slate-800 transition"
              >
                {session.role === "DEPT_OFFICER" && session.departmentId
                  ? `${session.departmentId} Page`
                  : "Departments"}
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

  const portalLabel =
    session.role === "CATEGORY_OFFICER"
      ? "Category Grievance Officer Portal"
      : session.role === "DEPT_OFFICER"
        ? "Departmental Officer Portal"
        : "Officer Workbench Portal";

  if (session.role === "CITIZEN") {
    return (
      <OfficerThemeProvider>
        <div className="officer-portal min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4">
        <div className="max-w-md w-full bg-white rounded-xl border border-slate-200 p-6 shadow-sm text-center space-y-4">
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
      </OfficerThemeProvider>
    );
  }

  const scopeChips = (
    <div className="hidden xl:flex items-center gap-1.5 text-xs">
      {session.departmentIds && session.departmentIds.length > 0 && (
        <span className="px-2.5 py-1 rounded-md bg-slate-100 text-[#334155] border border-slate-200 font-mono">
          Dept: {session.departmentIds.join(", ")}
        </span>
      )}
      {session.categoryIds && session.categoryIds.length > 0 && (
        <span className="px-2.5 py-1 rounded-md bg-teal-50 text-[#0D9488] border border-teal-200 font-semibold">
          Categories: {session.categoryIds.length}
        </span>
      )}
    </div>
  );

  return (
    <OfficerThemeProvider>
      <div className="officer-portal min-h-screen flex flex-col lg:flex-row bg-[#F8FAFC] text-[#172033]">
        {/* Desktop Left Sidebar */}
        <aside
          className={`officer-sidebar hidden lg:block bg-[#142B40] text-white shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-white/10 transition-all duration-200 ${
            collapsed ? "lg:w-20" : "lg:w-68"
          }`}
        >
          {renderSidebarBody(undefined, collapsed)}
        </aside>

        {/* Mobile Header + Drawer */}
        <div className="officer-sidebar-header lg:hidden h-14 bg-[#142B40] text-white px-4 flex items-center justify-between gap-3 sticky top-0 z-40 border-b border-white/10">
          <Link href="/" className="flex items-center gap-2">
            <div className="h-8 w-9 rounded-lg bg-white p-1 flex items-center justify-center">
              <Image
                src="/brand/samadhansetu-mark.png"
                alt="SamadhanSetu"
                width={32}
                height={20}
                className="h-5 w-auto object-contain"
              />
            </div>
            <div>
              <div className="font-heading font-bold text-sm leading-tight">SamadhanSetu</div>
              <div className="text-[11px] text-[#B8C7D6]">
                {ROLE_LABELS[session.role] ?? session.role}
              </div>
            </div>
          </Link>
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-expanded={mobileMenuOpen}
            aria-label={mobileMenuOpen ? "Close staff menu" : "Open staff menu"}
            className="p-2 rounded-lg bg-[#0B192C] hover:bg-[#1D3B63] cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="officer-sidebar lg:hidden bg-[#142B4A] text-white border-b border-slate-800">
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
                  <strong>Admin Inspection Mode (Read-Only)</strong> — Inspecting{" "}
                  <strong>{session.actorName}</strong> ({ROLE_LABELS[session.role] ?? session.role}). Initiated by{" "}
                  {session.supervisoryAdminName ?? "Admin"} (logged).
                </span>
              </div>
              <button
                type="button"
                onClick={async () => {
                  const params = new URLSearchParams(window.location.search);
                  const returnTo =
                    params.get("returnTo") ||
                    window.sessionStorage.getItem("ss_admin_inspection_return") ||
                    "/admin";
                  window.sessionStorage.removeItem("ss_admin_inspection_return");
                  await fetch("/api/session", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ action: "EXIT_SUPERVISORY" }),
                  });
                  window.location.href = returnTo.startsWith("/admin") ? returnTo : "/admin";
                }}
                className="h-8 px-3 rounded-lg bg-[#142B4A] text-white font-semibold hover:bg-[#1D3B63] cursor-pointer"
              >
                Exit Inspection
              </button>
            </div>
          )}

          {/* Unified Officer Command Navbar (English-Only + Theme Toggle + Search + Alerts + Profile) */}
          <OfficerNavbar
            portalLabel={portalLabel}
            title={title}
            subtitle={subtitle}
            session={session}
            roleLabel={ROLE_LABELS[session.role] ?? session.role}
            search={search}
            alertCount={alertCount}
            alertTitle="Officer Queue Alerts"
            alerts={alerts}
            extraStatusChips={scopeChips}
            profileLinks={[
              {
                label: "My Profile",
                href: "/profile",
                icon: "settings" as const,
              },
              ...(session.role === "ADMIN"
                ? [
                    {
                      label: "Open Super Admin Command Center",
                      href: "/admin",
                      icon: "external" as const,
                    },
                  ]
                : []),
              {
                label:
                  session.role === "DEPT_OFFICER" && session.departmentId
                    ? `${session.departmentId} Department Page`
                    : "Department Directory",
                href:
                  session.role === "DEPT_OFFICER" && session.departmentId
                    ? `/departments/${session.departmentId}`
                    : "/departments",
                icon: "external" as const,
              },
            ]}
          />

          <main className="flex-1 p-4 sm:p-6 space-y-5 max-w-full overflow-x-clip">
            {loading ? (
              <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-[#64748B]">
                Loading workspace...
              </div>
            ) : (
              children
            )}
          </main>
        </div>
      </div>
    </OfficerThemeProvider>
  );
}
