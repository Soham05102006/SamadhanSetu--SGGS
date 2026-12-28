"use client";

import React, { useEffect, useRef, useState } from "react";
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
import { performClientLogout } from "@/lib/logout-client";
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
  const cls = `w-4 h-4 shrink-0 ${active ? "text-[#D9561F]" : "text-[#8C4A2B]"}`;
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
  const hamburgerRef = useRef<HTMLButtonElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const wasMobileOpenRef = useRef(false);
  const allowedNav = getAllowedNavForRole(session.role);

  useEffect(() => {
    if (mobileMenuOpen) {
      wasMobileOpenRef.current = true;
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      const focusTimer = window.setTimeout(() => {
        closeBtnRef.current?.focus();
      }, 60);
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === "Escape") setMobileMenuOpen(false);
      };
      window.addEventListener("keydown", onKeyDown);
      return () => {
        window.clearTimeout(focusTimer);
        document.body.style.overflow = prevOverflow;
        window.removeEventListener("keydown", onKeyDown);
      };
    }

    if (wasMobileOpenRef.current) {
      wasMobileOpenRef.current = false;
      hamburgerRef.current?.focus();
    }
  }, [mobileMenuOpen]);

  const renderSidebarBody = (onItemClick?: () => void, isCompact = false) => (
    <div className="officer-sidebar flex flex-col justify-between h-full bg-[#F5E8DC] text-[#2C1E16]">
      <div className="p-3.5 sm:p-4 space-y-4 sm:space-y-5 overflow-y-auto overscroll-contain flex-1">
        <div className="flex items-center justify-between gap-2">
          <Link href="/" className="flex items-center gap-2.5 min-w-0 group">
            <div className="h-9 w-10 rounded-lg bg-[#FFFDFB] border border-[#E2D1C2] p-1 flex items-center justify-center shrink-0">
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
                <div className="font-heading font-bold text-sm leading-tight text-[#2C1E16] truncate">
                  SamadhanSetu
                </div>
                <div className="text-[11px] font-medium text-[#8C4A2B] truncate">
                  Staff Workbench
                </div>
              </div>
            )}
          </Link>

          {!onItemClick ? (
            <button
              type="button"
              onClick={() => setCollapsed((c) => !c)}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="hidden lg:inline-flex p-1.5 rounded-lg text-[#6E5647] hover:bg-[#EAD7C5] hover:text-[#2C1E16] transition-colors cursor-pointer shrink-0"
            >
              {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
            </button>
          ) : (
            <button
              ref={closeBtnRef}
              type="button"
              onClick={onItemClick}
              aria-label="Close navigation menu"
              className="lg:hidden p-2 rounded-lg text-[#6E5647] hover:bg-[#EAD7C5] hover:text-[#2C1E16] transition-colors cursor-pointer shrink-0"
            >
              <X className="w-4.5 h-4.5" />
            </button>
          )}
        </div>

        {/* Scoped Active Officer Card (No silent account switching) */}
        {!isCompact && (
          <div className="bg-[#EFE0D1] rounded-xl p-3 border border-[#E2D1C2] space-y-2">
            <div className="text-[10px] uppercase tracking-wider font-semibold text-[#6E5647] flex items-center gap-1.5">
              <UserCheck className="w-3.5 h-3.5 text-[#D9561F]" />
              {session.role === "ADMIN"
                ? "Active Administrator"
                : session.role === "DEPT_OFFICER"
                  ? "Active Department Officer"
                  : "Category Grievance Officer"}
            </div>
            <div className="rounded-lg bg-[#FFFDFB] border border-[#E2D1C2] px-2.5 py-2 space-y-1">
              <div className="text-xs font-bold text-[#2C1E16] leading-snug">
                {session.actorName.split("—")[0]?.trim() || session.actorName}
              </div>
              {session.departmentIds && session.departmentIds.length > 0 && (
                <div className="text-[11px] font-semibold text-[#D9561F] leading-snug">
                  {Array.from(new Set(session.departmentIds))
                    .map((id) => {
                      const match = departments.find((d) => d.department_id === id);
                      return match ? `${id} • ${match.department_name}` : id;
                    })
                    .join(", ")}
                </div>
              )}
              {session.role === "CATEGORY_OFFICER" && session.categoryIds && session.categoryIds.length > 0 && (
                <div className="text-[11px] font-semibold text-[#D9561F] leading-snug">
                  Assigned Categories: {session.categoryIds.length}
                </div>
              )}
            </div>
            <div className="text-[10px] text-[#6E5647] leading-relaxed">
              {session.role === "ADMIN"
                ? "Viewing platform-wide workbench."
                : session.role === "DEPT_OFFICER"
                  ? "Viewing only your assigned department's complaints, staff & details."
                  : "Viewing only your assigned grievance categories."}
            </div>
          </div>
        )}

        {/* Role-Appropriate Navigation */}
        <nav className="space-y-1" aria-label="Staff navigation">
          {allowedNav.map((item) => {
            const active = activeNav === item.id;
            const classes = `w-full min-h-[42px] flex items-center ${isCompact ? "justify-center" : "justify-between"} px-3 py-2.5 rounded-xl text-[13px] lg:text-xs font-semibold transition-all duration-150 active:scale-[0.99] cursor-pointer whitespace-nowrap ${
              active
                ? "bg-[#F0D5C6] text-[#D9561F] ring-1 ring-[#D9561F]/25 font-semibold"
                : "text-[#3D2B22] hover:bg-[#EAD7C5] hover:text-[#2C1E16]"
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

      <div className="officer-sidebar-footer p-3.5 border-t border-[#E2D1C2] space-y-2 shrink-0 bg-[#EFE0D1]">
        {!isCompact ? (
          <>
            {session.role === "ADMIN" && (
              <Link
                href="/admin"
                className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-xl bg-[#D9561F] hover:bg-[#C24916] text-xs font-bold text-white transition"
              >
                Admin Command Center
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            )}
            <button
              type="button"
              onClick={() => void performClientLogout({ redirectTo: "/" })}
              className="flex items-center justify-center gap-2 w-full px-3 py-2 rounded-xl bg-[#FFFDFB] hover:bg-rose-50 text-xs font-semibold text-[#2C1E16] hover:text-rose-700 border border-[#E2D1C2] transition cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5 text-[#D9561F]" />
              Logout
            </button>
            <div className={session.role === "ADMIN" ? "grid grid-cols-2 gap-1.5" : "grid grid-cols-1"}>
              <button
                type="button"
                onClick={() => {
                  onSelectNav("directory");
                  onItemClick?.();
                }}
                className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-[#FFFDFB] hover:bg-[#EAD7C5] text-[11px] font-medium text-[#3D2B22] border border-[#E2D1C2] transition cursor-pointer"
              >
                {session.role === "DEPT_OFFICER" && session.departmentId
                  ? `${session.departmentId} Guide`
                  : "Dept & Category Guide"}
              </button>
              {session.role === "ADMIN" && (
                <Link
                  href="/citizen"
                  className="flex items-center justify-center gap-1 px-2 py-1.5 rounded-lg bg-[#F0D5C6] hover:bg-[#EAD7C5] text-[11px] font-semibold text-[#D9561F] border border-[#E2D1C2] transition"
                >
                  Citizen View
                </Link>
              )}
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={() => void performClientLogout({ redirectTo: "/" })}
            title="Logout"
            className="flex items-center justify-center w-full py-2 rounded-lg bg-[#FFFDFB] hover:bg-rose-50 text-[#2C1E16] hover:text-rose-700 border border-[#E2D1C2] cursor-pointer"
          >
            <LogOut className="w-4 h-4 text-[#D9561F]" />
          </button>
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

  if (session.role === "CITIZEN" || session.role === "DEPT_STAFF") {
    const isFieldStaff = session.role === "DEPT_STAFF";
    return (
      <OfficerThemeProvider>
        <div className="officer-portal min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4">
        <div className="max-w-md w-full bg-white rounded-xl border border-slate-200 p-6 shadow-sm text-center space-y-4">
          <ShieldAlert className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="text-lg font-bold text-[#172B4D]">
            {isFieldStaff ? "Officer Portal Restricted (403)" : "Staff Sign-In Required"}
          </h1>
          <p className="text-sm text-[#64748B]">
            {isFieldStaff
              ? "Your Department Staff account is scoped to the Department Staff Portal. Please use your assigned portal or sign in with an Officer account."
              : "You are currently signed in as a Citizen. Please sign in with a Department Officer, Category Grievance Officer, or Admin account to access the Officer Workbench."}
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-1">
            <Link
              href="/login"
              className="px-4 py-2 rounded-xl bg-[#D9561F] text-white text-xs font-semibold hover:bg-[#C24916] transition"
            >
              Go to Sign-In
            </Link>
            <Link
              href={isFieldStaff ? "/field-staff" : "/citizen"}
              className="px-4 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#142B49] text-xs font-semibold"
            >
              {isFieldStaff ? "Return to Field Staff Portal" : "Return to Citizen Portal"}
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
          className={`officer-sidebar hidden lg:block bg-[#F5E8DC] text-[#2C1E16] shrink-0 lg:sticky lg:top-0 lg:h-screen border-r border-[#E2D1C2] transition-all duration-200 ${
            collapsed ? "lg:w-20" : "lg:w-64 xl:w-[272px]"
          }`}
        >
          {renderSidebarBody(undefined, collapsed)}
        </aside>

        {/* Mobile Header + Off-Canvas Drawer */}
        <div className="officer-sidebar-header lg:hidden h-14 bg-white text-[#0F172A] px-3.5 sm:px-4 flex items-center justify-between gap-2.5 sticky top-0 z-40 border-b border-[#E2E8F0]">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              ref={hamburgerRef}
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-expanded={mobileMenuOpen}
              aria-controls="staff-mobile-drawer"
              aria-label="Open navigation menu"
              className="p-2 -ml-1 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] border border-[#E2E8F0] text-[#334155] active:scale-95 transition-all cursor-pointer shrink-0"
            >
              <Menu className="w-5 h-5" aria-hidden="true" />
            </button>

            <Link href="/" className="flex items-center gap-2 min-w-0">
              <div className="h-8 w-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-1 flex items-center justify-center shrink-0">
                <Image
                  src="/brand/samadhansetu-mark.png"
                  alt="SamadhanSetu"
                  width={32}
                  height={20}
                  className="h-5 w-auto object-contain"
                />
              </div>
              <div className="min-w-0">
                <div className="font-heading font-bold text-sm leading-tight truncate text-[#0F172A]">SamadhanSetu</div>
                <div className="text-[11px] text-[#64748B] truncate">
                  {ROLE_LABELS[session.role] ?? session.role}
                </div>
              </div>
            </Link>
          </div>
        </div>

        {/* Smooth Slide-In / Slide-Out Mobile Overlay Drawer */}
        <div
          className={`lg:hidden fixed inset-0 z-50 transition-[visibility] duration-300 ${
            mobileMenuOpen ? "visible" : "invisible pointer-events-none"
          }`}
          aria-hidden={!mobileMenuOpen}
        >
          <div
            onClick={() => setMobileMenuOpen(false)}
            className={`fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] transition-opacity duration-300 ease-out ${
              mobileMenuOpen ? "opacity-100" : "opacity-0"
            }`}
            aria-hidden="true"
          />
          <aside
            id="staff-mobile-drawer"
            role="dialog"
            aria-modal="true"
            aria-label="Mobile Staff Navigation"
            className={`officer-sidebar fixed inset-y-0 left-0 w-[82vw] max-w-[300px] h-full bg-white text-[#334155] shadow-2xl border-r border-[#E2E8F0] flex flex-col transform transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] ${
              mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
            }`}
          >
            {renderSidebarBody(() => setMobileMenuOpen(false), false)}
          </aside>
        </div>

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
              {
                label: "Active Sessions",
                onClick: () => onSelectNav("sessions"),
                icon: "external" as const,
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

          <main className="flex-1 p-3 sm:p-5 lg:p-6 space-y-4 sm:space-y-5 max-w-full overflow-x-clip">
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
