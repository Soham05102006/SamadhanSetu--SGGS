"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  BarChart3,
  Bot,
  Building2,
  CalendarCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  ExternalLink,
  FileText,
  FolderCog,
  Inbox,
  LayoutDashboard,
  Loader2,
  LogOut,
  Map as MapIcon,
  Menu,
  MessageSquare,
  Search,
  Settings,
  ShieldAlert,
  UserCheck,
  UserCircle2,
  Users,
  X,
} from "lucide-react";
import { useAdminContext } from "@/components/admin/AdminContext";
import { ProfileNavAvatar } from "@/components/profile/ProfileNavAvatar";
import {
  canRoleAccessAdminNav,
  getAdminNavForRole,
  resolveActiveAdminNav,
  type AdminNavItem,
} from "@/lib/admin-navigation";
import type { LangCode } from "@/lib/i18n";

function renderNavIcon(icon: AdminNavItem["icon"], active: boolean) {
  const cls = `w-4 h-4 shrink-0 ${active ? "text-white" : "text-[#5EEAD4]"}`;
  switch (icon) {
    case "LayoutDashboard":
      return <LayoutDashboard className={cls} aria-hidden="true" />;
    case "ClipboardList":
      return <ClipboardList className={cls} aria-hidden="true" />;
    case "UserCheck":
      return <UserCheck className={cls} aria-hidden="true" />;
    case "Building2":
      return <Building2 className={cls} aria-hidden="true" />;
    case "Users":
      return <Users className={cls} aria-hidden="true" />;
    case "CalendarCheck":
      return <CalendarCheck className={cls} aria-hidden="true" />;
    case "FolderCog":
      return <FolderCog className={cls} aria-hidden="true" />;
    case "Map":
      return <MapIcon className={cls} aria-hidden="true" />;
    case "BarChart3":
      return <BarChart3 className={cls} aria-hidden="true" />;
    case "MessageSquare":
      return <MessageSquare className={cls} aria-hidden="true" />;
    case "Inbox":
      return <Inbox className={cls} aria-hidden="true" />;
    case "FileText":
      return <FileText className={cls} aria-hidden="true" />;
    case "Bot":
      return <Bot className={cls} aria-hidden="true" />;
    case "Settings":
      return <Settings className={cls} aria-hidden="true" />;
    case "UserCircle":
      return <UserCircle2 className={cls} aria-hidden="true" />;
  }
}

export function AdminAccessDenied({
  requiredRole = "Super Admin (ADMIN)",
  message,
  fallbackHref,
  fallbackLabel,
}: {
  requiredRole?: string;
  message?: string;
  fallbackHref?: string;
  fallbackLabel?: string;
}) {
  return (
    <div className="max-w-lg mx-auto my-12 bg-white rounded-2xl border border-[#E2E8F0] p-7 shadow-sm text-center space-y-4">
      <div className="w-12 h-12 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto">
        <ShieldAlert className="w-6 h-6 text-rose-700" />
      </div>
      <h2 className="text-lg font-bold text-[#172B4D]">Access Restricted (403)</h2>
      <p className="text-xs text-[#334155] leading-relaxed">
        {message ??
          `This module requires ${requiredRole} authorization. Both navigation permissions and backend APIs independently enforce server-side authorization.`}
      </p>
      <div className="flex flex-wrap justify-center gap-3 pt-1">
        <Link
          href="/login"
          className="px-4 py-2 rounded-xl bg-[#142B49] text-white text-xs font-semibold hover:bg-[#2563EB] transition"
        >
          Switch Account (Demo)
        </Link>
        {fallbackHref && fallbackLabel && (
          <Link
            href={fallbackHref}
            className="px-4 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#172B4D] text-xs font-semibold hover:bg-[#F1F5F9] transition"
          >
            {fallbackLabel}
          </Link>
        )}
      </div>
    </div>
  );
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { booting, session, badgeCounts, lang, setLang } = useAdminContext();

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [globalSearch, setGlobalSearch] = useState("");
  const [searchBusy, setSearchBusy] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<{
    query: string;
    grievances: Array<{
      grievance_id: string;
      subcategory: string;
      department_id: string;
      status: string;
      location: string;
    }>;
    departments: Array<{ department_id: string; department_name: string }>;
    categories: Array<{ category_id: string; subcategory: string }>;
    staff: Array<{ user_id: string; full_name: string; role: string }>;
    incidents: Array<{ incident_id: string; title: string; complaint_count: number }>;
  } | null>(null);

  const navRef = useRef<HTMLElement | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("samadhan_admin_sidebar_collapsed");
      if (saved === "true") setCollapsed(true);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("samadhan_admin_sidebar_collapsed", String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  // Clear pending nav indicator & mobile drawer when route changes
  useEffect(() => {
    setPendingHref(null);
    setMobileOpen(false);
  }, [pathname]);

  // Prevent background scrolling while mobile drawer is open + Escape key handler
  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen]);

  const activeItem = resolveActiveAdminNav(pendingHref ?? pathname);

  function handleNavKeyDown(e: React.KeyboardEvent<HTMLElement>) {
    if (!navRef.current) return;
    const links = Array.from(
      navRef.current.querySelectorAll<HTMLAnchorElement>("a[data-nav-item='true']")
    );
    const idx = links.findIndex((el) => el === document.activeElement);
    if (idx === -1) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      links[(idx + 1) % links.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      links[(idx - 1 + links.length) % links.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      links[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      links[links.length - 1]?.focus();
    }
  }

  async function runGlobalSearch(e: React.FormEvent) {
    e.preventDefault();
    setSearchError(null);
    const q = globalSearch.trim();
    if (!q) {
      setSearchResults(null);
      return;
    }
    searchAbortRef.current?.abort();
    const ctrl = new AbortController();
    searchAbortRef.current = ctrl;
    setSearchBusy(true);
    try {
      const res = await fetch(`/api/admin/search?q=${encodeURIComponent(q)}`, {
        signal: ctrl.signal,
      });
      const data = await res.json();
      if (!res.ok) {
        setSearchError(data.error ?? "Search failed.");
      } else {
        setSearchResults(data);
      }
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setSearchError("Network error while searching.");
      }
    } finally {
      if (searchAbortRef.current === ctrl) {
        setSearchBusy(false);
      }
    }
  }

  if (booting) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] text-sm font-medium text-[#142B49]">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#142B49] text-white flex items-center justify-center font-bold text-xs border border-[#2563EB]">
            SS
          </div>
          <span>Loading Samadhan Setu Command Center...</span>
        </div>
      </div>
    );
  }

  if (!session || session.role === "CITIZEN") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4">
        <AdminAccessDenied
          requiredRole="Super Admin (or Authorized Staff)"
          message="Citizens cannot access the Samadhan Setu Super Admin Command Center. Sign in with an Admin or authorized staff demo account."
          fallbackHref="/citizen"
          fallbackLabel="Return to Citizen Portal"
        />
      </div>
    );
  }

  const allowedNav = getAdminNavForRole(session.role);
  const currentRouteItem = resolveActiveAdminNav(pathname);
  const routePermitted = canRoleAccessAdminNav(session.role, currentRouteItem.id);
  const firstPermittedHref = allowedNav[0]?.href ?? "/staff";

  const renderSidebarBody = (isCompact: boolean, isMobile = false) => (
    <div className="flex flex-col h-full bg-[#142B49] text-white select-none">
      {/* Sticky / Fixed Sidebar Header */}
      <div className="px-3.5 py-4 border-b border-white/10 shrink-0 flex items-center justify-between gap-2 bg-[#0F213A]">
        <Link
          href={session.role === "ADMIN" ? "/admin" : firstPermittedHref}
          className="flex items-center gap-2.5 min-w-0 group"
        >
          <div className="w-9 h-9 rounded-xl bg-[#2563EB] border border-blue-400/40 flex items-center justify-center shrink-0 shadow-xs">
            <span className="font-bold text-sm tracking-tight text-white">SS</span>
          </div>
          {!isCompact && (
            <div className="min-w-0">
              <div className="font-bold text-[15px] tracking-tight leading-tight text-white truncate">
                Samadhan Setu
              </div>
              <div className="text-[11px] font-medium text-[#5EEAD4] truncate mt-0.5">
                Super Admin Command Center
              </div>
            </div>
          )}
        </Link>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            aria-label="Close navigation drawer"
            className="p-1.5 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleCollapsed}
            aria-expanded={!isCompact}
            aria-label={isCompact ? "Expand sidebar" : "Collapse sidebar"}
            title={isCompact ? "Expand sidebar" : "Collapse sidebar"}
            className="hidden lg:inline-flex p-1.5 rounded-lg text-slate-300 hover:bg-white/10 hover:text-white transition-colors shrink-0 cursor-pointer"
          >
            {isCompact ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Scrollable Navigation Menu (Exact 14 Items in Exact Order) */}
      <nav
        ref={!isMobile ? navRef : undefined}
        onKeyDown={handleNavKeyDown}
        aria-label="Super Admin Navigation"
        className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-3 space-y-1"
      >
        {allowedNav.map((item) => {
          const isActive = activeItem.id === item.id;
          const isPending = pendingHref === item.href && pathname !== item.href;
          const badgeVal = item.hasComplaintBadge ? badgeCounts?.totalComplaints : undefined;

          return (
            <Link
              key={item.id}
              href={item.href}
              prefetch={true}
              data-nav-item="true"
              aria-current={isActive ? "page" : undefined}
              onClick={() => {
                if (pathname !== item.href) {
                  setPendingHref(item.href);
                }
              }}
              title={
                isCompact
                  ? `${item.label}${badgeVal !== undefined ? ` (${badgeVal})` : ""}`
                  : undefined
              }
              className={`group relative flex items-center ${
                isCompact ? "justify-center px-2" : "justify-between px-3"
              } h-10 rounded-xl text-[13px] transition-colors duration-100 focus-visible:outline-2 focus-visible:outline-[#2563EB] ${
                isActive
                  ? "bg-[#2563EB] text-white font-semibold ring-1 ring-blue-400/40 shadow-xs"
                  : "text-slate-200 font-medium hover:bg-white/10 hover:text-white"
              }`}
            >
              <span className={`flex items-center ${isCompact ? "justify-center" : "gap-2.5 min-w-0"}`}>
                {renderNavIcon(item.icon, isActive)}
                {!isCompact && <span className="truncate">{item.label}</span>}
              </span>

              {!isCompact && isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-white/90 shrink-0" />
              ) : (
                !isCompact &&
                badgeVal !== undefined && (
                  <span
                    className={`ml-2 px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums shrink-0 ${
                      isActive ? "bg-white/20 text-white" : "bg-[#0D9488] text-white"
                    }`}
                    title={`${badgeCounts?.openComplaints ?? 0} open of ${badgeVal} total`}
                  >
                    {badgeVal}
                  </span>
                )
              )}

              {isCompact && badgeVal !== undefined && (
                <span
                  className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#0D9488]"
                  aria-hidden="true"
                />
              )}

              {/* Styled Tooltip in Collapsed Mode */}
              {isCompact && (
                <span
                  role="tooltip"
                  className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity absolute left-full ml-2.5 z-50 whitespace-nowrap rounded-lg bg-[#0F213A] border border-white/15 px-2.5 py-1.5 text-xs font-medium text-white shadow-lg"
                >
                  {item.label}
                  {badgeVal !== undefined && (
                    <span className="ml-2 px-1.5 py-0.5 rounded-full bg-[#0D9488] text-white text-[10px] font-bold tabular-nums">
                      {badgeVal}
                    </span>
                  )}
                </span>
              )}
            </Link>
          );
        })}
      </nav>

      {/* Sidebar Bottom Session Footer */}
      <div className="p-3 border-t border-white/10 bg-[#0F213A] shrink-0 space-y-2.5">
        {!isCompact && (
          <Link
            href="/profile"
            className="flex items-center gap-2.5 min-w-0 px-2 py-1.5 rounded-lg hover:bg-white/10 transition-colors"
            title="Open My Profile"
          >
            <ProfileNavAvatar
              userId={session.userId}
              name={session.actorName}
              alt={`${session.actorName} profile picture`}
              className="w-7 h-7"
              fallbackClassName="bg-[#2563EB] text-white text-[11px] font-semibold"
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">{session.actorName}</div>
              <div className="text-[11px] text-slate-300 truncate">
                Role: {session.role} • My Profile →
              </div>
            </div>
          </Link>
        )}
        <div className={isCompact ? "flex flex-col gap-1.5" : "grid grid-cols-2 gap-2"}>
          <Link
            href="/login"
            title="Switch Account"
            className="h-8 flex items-center justify-center gap-1.5 px-2 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-xs font-semibold text-slate-200 border border-white/10 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5 text-[#5EEAD4]" aria-hidden="true" />
            {!isCompact && <span>Switch</span>}
          </Link>
          <Link
            href="/staff"
            title="Staff Workbench"
            className="h-8 flex items-center justify-center gap-1.5 px-2 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-xs font-semibold text-white transition-colors"
          >
            {!isCompact && <span>Staff View</span>}
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex flex-col lg:flex-row bg-[#F8FAFC] text-[#172B4D]">
      {/* Desktop Fixed Collapsible Sidebar */}
      <aside
        className={`hidden lg:block lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 bg-[#142B49] border-r border-[#0F213A] transition-all duration-150 ${
          collapsed ? "lg:w-[76px]" : "lg:w-72"
        }`}
      >
        {renderSidebarBody(collapsed, false)}
      </aside>

      {/* Mobile / Tablet Top Sticky Header */}
      <div className="lg:hidden bg-[#0F213A] text-white px-4 py-3 flex items-center justify-between gap-3 sticky top-0 z-40 border-b border-white/10">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-[#2563EB] border border-blue-400/40 flex items-center justify-center font-bold text-xs text-white shrink-0">
            SS
          </div>
          <div className="min-w-0">
            <div className="font-bold text-sm leading-tight truncate">Samadhan Setu</div>
            <div className="text-[11px] text-[#5EEAD4] truncate">{activeItem.label}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          className="p-2 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white border border-white/10 transition-colors cursor-pointer"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Off-Canvas Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-[1px] transition-opacity"
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
          />
          <aside
            className="relative z-10 w-72 max-w-[85vw] h-full bg-[#142B49] shadow-2xl flex flex-col"
            aria-label="Mobile Super Admin Navigation"
          >
            {renderSidebarBody(false, true)}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-all duration-150 ${
          collapsed ? "lg:pl-[76px]" : "lg:pl-72"
        }`}
      >
        {/* Top Command Header */}
        <header className="bg-white border-b border-[#E2E8F0] px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-[#64748B]">
              Super Admin Command Center /{" "}
              <span className="text-[#142B49] font-semibold">{activeItem.label}</span>
              {pendingHref && pendingHref !== pathname && (
                <span className="ml-2 inline-flex items-center gap-1 text-[#2563EB] font-semibold">
                  <Loader2 className="w-3 h-3 animate-spin" /> Loading view...
                </span>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#142B49] leading-tight mt-0.5">
              {activeItem.label}
            </h1>
            <p className="text-xs text-[#64748B] mt-0.5">{activeItem.description}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {session.role === "ADMIN" && (
              <form onSubmit={runGlobalSearch} className="flex items-center gap-1.5">
                <div className="relative flex items-center">
                  <Search className="w-4 h-4 text-[#64748B] absolute left-3 pointer-events-none" />
                  <input
                    type="text"
                    aria-label="Global admin search"
                    value={globalSearch}
                    onChange={(e) => setGlobalSearch(e.target.value)}
                    placeholder="Search ID, officer, locality..."
                    className="h-9 pl-9 pr-3 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] text-[13px] text-[#172B4D] placeholder:text-[#64748B] w-44 sm:w-56 focus:bg-white"
                  />
                </div>
                <button
                  type="submit"
                  disabled={searchBusy}
                  className="h-9 px-3.5 rounded-[10px] bg-[#142B49] text-white text-xs font-semibold hover:bg-[#2563EB] disabled:opacity-60 transition cursor-pointer inline-flex items-center gap-1.5"
                >
                  {searchBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Go
                </button>
              </form>
            )}

            <div
              className="h-9 inline-flex items-center rounded-[10px] bg-[#F8FAFC] p-1 border border-[#E2E8F0]"
              role="group"
              aria-label="Portal language"
            >
              {(["en", "hi", "mr"] as LangCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`h-7 px-2.5 rounded-[7px] text-xs font-semibold transition cursor-pointer ${
                    lang === code
                      ? "bg-[#142B49] text-white"
                      : "text-[#334155] hover:bg-white/70"
                  }`}
                >
                  {code === "en" ? "EN" : code === "hi" ? "हिन्दी" : "मराठी"}
                </button>
              ))}
            </div>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 space-y-5 max-w-full overflow-x-hidden">
          {searchError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-900 flex items-center justify-between">
              <span>{searchError}</span>
              <button type="button" onClick={() => setSearchError(null)} className="underline">
                Dismiss
              </button>
            </div>
          )}

          {searchResults && (
            <div className="bg-white rounded-xl border border-[#E2E8F0] p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="text-xs font-semibold text-[#172B4D]">
                  Global Search Results for &ldquo;{searchResults.query}&rdquo;
                </div>
                <button
                  type="button"
                  onClick={() => setSearchResults(null)}
                  className="text-xs font-semibold text-[#64748B] hover:text-[#172B4D] cursor-pointer"
                >
                  Close
                </button>
              </div>
              {searchResults.grievances.length === 0 &&
              searchResults.departments.length === 0 &&
              searchResults.categories.length === 0 &&
              searchResults.staff.length === 0 &&
              searchResults.incidents.length === 0 ? (
                <div className="text-xs text-[#64748B]">No matching records found.</div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3 text-xs">
                  {searchResults.grievances.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-semibold text-[#142B49]">
                        Complaints ({searchResults.grievances.length})
                      </div>
                      {searchResults.grievances.map((g) => (
                        <button
                          key={g.grievance_id}
                          type="button"
                          onClick={() => {
                            setSearchResults(null);
                            router.push(`/admin/complaints?grievanceId=${encodeURIComponent(g.grievance_id)}`);
                          }}
                          className="w-full text-left p-2 rounded-lg bg-[#F8FAFC] hover:bg-blue-50 border border-[#E2E8F0] cursor-pointer"
                        >
                          <div className="font-semibold text-[#142B49]">
                            {g.grievance_id} • {g.status}
                          </div>
                          <div className="text-[#334155] truncate">
                            {g.subcategory} ({g.location})
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.departments.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-semibold text-[#142B49]">
                        Departments ({searchResults.departments.length})
                      </div>
                      {searchResults.departments.map((d) => (
                        <button
                          key={d.department_id}
                          type="button"
                          onClick={() => {
                            setSearchResults(null);
                            router.push(`/admin/departments-sla?q=${encodeURIComponent(d.department_id)}`);
                          }}
                          className="w-full text-left p-2 rounded-lg bg-[#F8FAFC] hover:bg-blue-50 border border-[#E2E8F0] cursor-pointer"
                        >
                          <div className="font-semibold text-[#142B49]">
                            {d.department_id} • {d.department_name}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.staff.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-semibold text-[#142B49]">
                        Officers ({searchResults.staff.length})
                      </div>
                      {searchResults.staff.map((st) => (
                        <button
                          key={st.user_id}
                          type="button"
                          onClick={() => {
                            setSearchResults(null);
                            router.push(
                              st.role === "CATEGORY_OFFICER"
                                ? "/admin/grievance-officers"
                                : "/admin/department-officers"
                            );
                          }}
                          className="w-full text-left p-2 rounded-lg bg-[#F8FAFC] hover:bg-blue-50 border border-[#E2E8F0] cursor-pointer"
                        >
                          <div className="font-semibold text-[#142B49]">
                            {st.full_name} ({st.role})
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {!routePermitted ? (
            <AdminAccessDenied
              requiredRole="Super Admin (ADMIN)"
              message={`Your current role (${session.role}) is not authorized to open '${currentRouteItem.label}'. Only permitted modules are accessible from the navigation menu.`}
              fallbackHref={firstPermittedHref}
              fallbackLabel={`Open ${allowedNav[0]?.label ?? "Permitted Workspace"}`}
            />
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
