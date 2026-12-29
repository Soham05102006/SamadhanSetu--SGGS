"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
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
  Flame,
  FolderCog,
  Inbox,
  LayoutDashboard,
  Loader2,
  LogOut,
  Map as MapIcon,
  Menu,
  MessageSquare,
  Monitor,
  Newspaper,
  Settings,
  ShieldAlert,
  UserCheck,
  UserCircle,
  Users,
  X,
} from "lucide-react";
import { useAdminContext } from "@/components/admin/AdminContext";
import { performClientLogout } from "@/lib/logout-client";
import { OfficerNavbar } from "@/components/officer/OfficerNavbar";
import {
  canRoleAccessAdminNav,
  getAdminNavForRole,
  resolveActiveAdminNav,
  type AdminNavItem,
} from "@/lib/admin-navigation";

function renderNavIcon(icon: AdminNavItem["icon"], active: boolean) {
  const cls = `w-4 h-4 shrink-0 ${active ? "text-[#D9561F]" : "text-[#8C4A2B]"}`;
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
    case "Flame":
      return <Flame className={cls} aria-hidden="true" />;
    case "MessageSquare":
      return <MessageSquare className={cls} aria-hidden="true" />;
    case "Newspaper":
      return <Newspaper className={cls} aria-hidden="true" />;
    case "Inbox":
      return <Inbox className={cls} aria-hidden="true" />;
    case "FileText":
      return <FileText className={cls} aria-hidden="true" />;
    case "Bot":
      return <Bot className={cls} aria-hidden="true" />;
    case "Settings":
      return <Settings className={cls} aria-hidden="true" />;
    case "ShieldAlert":
      return <ShieldAlert className={cls} aria-hidden="true" />;
    case "UserCircle":
      return <UserCircle className={cls} aria-hidden="true" />;
    case "Monitor":
      return <Monitor className={cls} aria-hidden="true" />;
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
    <div className="max-w-lg mx-auto my-12 bg-white rounded-lg border border-slate-200 p-7 shadow-sm text-center space-y-4">
      <div className="w-12 h-12 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-center mx-auto">
        <ShieldAlert className="w-6 h-6 text-rose-700" />
      </div>
      <h2 className="text-lg font-bold text-[#172033]">Access Restricted (403)</h2>
      <p className="text-xs text-[#334155] leading-relaxed">
        {message ??
          `This module requires ${requiredRole} authorization. Both navigation permissions and backend APIs independently enforce server-side authorization.`}
      </p>
      <div className="flex flex-wrap justify-center gap-3 pt-1">
        <Link
          href="/login"
          className="px-4 py-2 rounded-lg bg-[#142B4A] text-white text-xs font-semibold hover:bg-[#1D3B63] transition"
        >
          Sign In
        </Link>
        {fallbackHref && fallbackLabel && (
          <Link
            href={fallbackHref}
            className="px-4 py-2 rounded-lg bg-[#F8FAFC] border border-slate-200 text-[#172033] text-xs font-semibold hover:bg-slate-100 transition"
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
  const { booting, session, badgeCounts } = useAdminContext();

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
      <div className="officer-portal min-h-screen flex items-center justify-center bg-[#F8FAFC] text-sm font-medium text-[#142B4A]">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-[#142B4A] text-white flex items-center justify-center font-bold text-xs border border-[#2563EB]">
            SS
          </div>
          <span>Loading Samadhan Setu Command Center...</span>
        </div>
      </div>
    );
  }

  if (!session || session.role !== "ADMIN") {
    const isStaff = session?.role === "DEPT_OFFICER" || session?.role === "CATEGORY_OFFICER";
    const isFieldStaff = session?.role === "DEPT_STAFF";
    return (
      <div className="officer-portal min-h-screen flex items-center justify-center bg-[#F8FAFC] p-4">
        <AdminAccessDenied
          requiredRole="Super Admin (ADMIN)"
          message={
            isStaff
              ? "Officers cannot access the Super Admin Command Center. Please use your assigned Officer Workbench."
              : isFieldStaff
                ? "Department Staff cannot access the Super Admin Command Center. Please use the Department Staff Portal."
                : "Citizens cannot access the Samadhan Setu Super Admin Command Center. Sign in with an Admin account."
          }
          fallbackHref={isStaff ? "/staff" : isFieldStaff ? "/field-staff" : "/citizen"}
          fallbackLabel={
            isStaff
              ? "Return to Officer Portal"
              : isFieldStaff
                ? "Return to Field Staff Portal"
                : "Return to Citizen Portal"
          }
        />
      </div>
    );
  }

  const allowedNav = getAdminNavForRole(session.role);
  const currentRouteItem = resolveActiveAdminNav(pathname);
  const routePermitted = canRoleAccessAdminNav(session.role, currentRouteItem.id);
  const firstPermittedHref = allowedNav[0]?.href ?? "/staff";

  const renderSidebarBody = (isCompact: boolean, isMobile = false) => (
    <div className="officer-sidebar flex flex-col h-full bg-[#F5E8DC] text-[#2C1E16] select-none">
      {/* Sticky / Fixed Sidebar Header */}
      <div className="officer-sidebar-header px-3.5 py-3.5 border-b border-[#E2D1C2] shrink-0 flex items-center justify-between gap-2 bg-[#F5E8DC]">
        <Link
          href={session.role === "ADMIN" ? "/admin" : firstPermittedHref}
          className="flex items-center gap-2.5 min-w-0 group"
        >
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
              <div className="font-heading font-bold text-[15px] tracking-tight leading-tight text-[#2C1E16] truncate">
                SamadhanSetu
              </div>
              <div className="text-[11px] font-medium text-[#8C4A2B] truncate mt-0.5">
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
            className="p-1.5 rounded-lg text-[#6E5647] hover:bg-[#EAD7C5] hover:text-[#2C1E16] transition-colors cursor-pointer"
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
            className="hidden lg:inline-flex p-1.5 rounded-lg text-[#6E5647] hover:bg-[#EAD7C5] hover:text-[#2C1E16] transition-colors shrink-0 cursor-pointer"
          >
            {isCompact ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
          </button>
        )}
      </div>

      {/* Scrollable Navigation Menu Grouped by Section */}
      <nav
        ref={!isMobile ? navRef : undefined}
        onKeyDown={handleNavKeyDown}
        aria-label="Super Admin Navigation"
        className="flex-1 overflow-y-auto overflow-x-hidden px-2.5 py-3 space-y-3"
      >
        {(["OPERATIONS", "CONFIGURATION", "ANALYTICS", "GOVERNANCE"] as const).map((sectionName, sIdx) => {
          const sectionItems = allowedNav.filter((it) => it.section === sectionName);
          if (sectionItems.length === 0) return null;
          return (
            <div key={sectionName} className="space-y-1">
              {!isCompact ? (
                <div className="px-3 pt-1 pb-0.5 text-[10px] font-bold tracking-wider text-[#8C4A2B]/80 uppercase">
                  {sectionName}
                </div>
              ) : (
                sIdx > 0 && <div className="mx-2 my-1.5 h-px bg-[#E5D6C6]" aria-hidden="true" />
              )}
              {sectionItems.map((item) => {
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
                    } h-10 rounded-md text-[13px] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-[#D9561F] ${
                      isActive
                        ? "bg-[#F0D5C6] text-[#D9561F] ring-1 ring-[#D9561F]/25 font-semibold"
                        : "text-[#3D2B22] font-medium hover:bg-[#EAD7C5] hover:text-[#2C1E16]"
                    }`}
                  >
                    <span className={`flex items-center ${isCompact ? "justify-center" : "gap-2.5 min-w-0"}`}>
                      {renderNavIcon(item.icon, isActive)}
                      {!isCompact && <span className="truncate">{item.label}</span>}
                    </span>

                    {!isCompact && isPending ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D9561F] shrink-0" />
                    ) : (
                      !isCompact &&
                      badgeVal !== undefined && (
                        <span
                          className={`ml-2 px-2 py-0.5 rounded-[4px] text-[11px] font-bold tabular-nums shrink-0 ${
                            isActive ? "bg-[#D9561F] text-white" : "bg-[#E2D1C2] text-[#3D2B22]"
                          }`}
                          title={`${badgeCounts?.openComplaints ?? 0} open of ${badgeVal} total`}
                        >
                          {badgeVal}
                        </span>
                      )
                    )}

                    {isCompact && badgeVal !== undefined && (
                      <span
                        className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#D9561F]"
                        aria-hidden="true"
                      />
                    )}

                    {/* Styled Tooltip in Collapsed Mode */}
                    {isCompact && (
                      <span
                        role="tooltip"
                        className="pointer-events-none opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity absolute left-full ml-2.5 z-50 whitespace-nowrap rounded-lg bg-[#2C1E16] border border-[#6E5647] px-2.5 py-1.5 text-xs font-medium text-white shadow-lg"
                      >
                        {item.label}
                        {badgeVal !== undefined && (
                          <span className="ml-2 px-1.5 py-0.5 rounded-[4px] bg-[#D9561F] text-white text-[10px] font-bold tabular-nums">
                            {badgeVal}
                          </span>
                        )}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>

      {/* Sidebar Bottom Session Footer */}
      <div className="officer-sidebar-footer p-3 border-t border-[#E2D1C2] bg-[#EFE0D1] shrink-0 space-y-2.5">
        {!isCompact && (
          <div className="min-w-0 px-1">
            <div className="text-xs font-semibold text-[#2C1E16] truncate">{session.actorName}</div>
            <div className="text-[11px] text-[#6E5647] truncate">
              Role: {session.role}
            </div>
          </div>
        )}
        <div className={isCompact ? "flex flex-col gap-1.5" : "grid grid-cols-2 gap-2"}>
          <button
            type="button"
            onClick={() => void performClientLogout({ redirectTo: "/" })}
            title="Logout"
            className="h-8 flex items-center justify-center gap-1.5 px-2 rounded-lg bg-[#FFFDFB] hover:bg-rose-50 text-xs font-semibold text-[#2C1E16] hover:text-rose-700 border border-[#E2D1C2] transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5 text-[#D9561F]" aria-hidden="true" />
            {!isCompact && <span>Logout</span>}
          </button>
          <Link
            href="/staff"
            title="Staff Workbench"
            className="h-8 flex items-center justify-center gap-1.5 px-2 rounded-lg bg-[#D9561F] hover:bg-[#C24916] text-xs font-semibold text-white transition-colors"
          >
            {!isCompact && <span>Staff View</span>}
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <div className="officer-portal min-h-screen flex flex-col lg:flex-row bg-[#F8FAFC] text-[#172033]">
      {/* Desktop Fixed Collapsible Sidebar */}
      <aside
        className={`officer-sidebar hidden lg:block lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 bg-[#F5E8DC] border-r border-[#E2D1C2] transition-all duration-150 ${
          collapsed ? "lg:w-[76px]" : "lg:w-72"
        }`}
      >
        {renderSidebarBody(collapsed, false)}
      </aside>

      {/* Mobile / Tablet Top Sticky Header */}
      <div className="officer-sidebar-header lg:hidden h-14 bg-white text-[#0F172A] px-4 flex items-center justify-between gap-3 sticky top-0 z-40 border-b border-[#E2E8F0]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#2563EB] flex items-center justify-center font-extrabold text-xs text-white shrink-0">
            SS
          </div>
          <div className="min-w-0">
            <div className="font-bold text-sm leading-tight truncate text-[#0F172A]">Samadhan Setu</div>
            <div className="text-[11px] text-[#64748B] truncate">{activeItem.label}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setMobileOpen((v) => !v)}
          aria-expanded={mobileOpen}
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          className="p-2 rounded-lg bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#334155] border border-[#E2E8F0] transition-colors cursor-pointer"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Mobile Off-Canvas Drawer */}
      {mobileOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-slate-900/40 backdrop-blur-[2px] animate-backdrop-in"
            aria-hidden="true"
            onClick={() => setMobileOpen(false)}
          />
          <aside
            className="officer-sidebar relative z-10 w-72 max-w-[85vw] h-full bg-white shadow-2xl border-r border-[#E2E8F0] flex flex-col animate-drawer-in"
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
        {/* Unified Officer Command Header (English-Only + Theme Toggle + Search + Alerts + Profile) */}
        <OfficerNavbar
          portalLabel="Super Admin Command Center"
          title={activeItem.label}
          subtitle={activeItem.description}
          isLoadingRoute={Boolean(pendingHref && pendingHref !== pathname)}
          session={session}
          roleLabel="Super Admin"
          search={
            session.role === "ADMIN"
              ? {
                  value: globalSearch,
                  onChange: setGlobalSearch,
                  onSubmit: runGlobalSearch,
                  onClear: () => {
                    setGlobalSearch("");
                    setSearchResults(null);
                  },
                  placeholder: "Search ID, officer, locality...",
                  ariaLabel: "Global admin search",
                  busy: searchBusy,
                }
              : undefined
          }
          alertCount={
            (badgeCounts?.overdueComplaints ?? 0) +
            (badgeCounts?.quarantinedComplaints ?? 0) +
            (badgeCounts?.pendingRequests ?? 0) +
            (badgeCounts?.unreadMessages ?? 0)
          }
          alertTitle="Command Center Alerts"
          alerts={[
            {
              id: "open",
              label: "Active Open Complaints",
              count: badgeCounts?.openComplaints ?? 0,
              tone: "blue",
              href: "/admin/complaints",
            },
            {
              id: "overdue",
              label: "Overdue SLA Breaches",
              count: badgeCounts?.overdueComplaints ?? 0,
              tone: "rose",
              href: "/admin/complaints?overdueOnly=true",
            },
            {
              id: "quarantine",
              label: "Quarantined / Held Items",
              count: badgeCounts?.quarantinedComplaints ?? 0,
              tone: "amber",
              href: "/admin/complaints?humanReviewOnly=true",
            },
            {
              id: "requests",
              label: "Pending Requests Inbox",
              count: badgeCounts?.pendingRequests ?? 0,
              tone: "teal",
              href: "/admin/requests",
            },
            {
              id: "messages",
              label: "Unread Responses & Messages",
              count: badgeCounts?.unreadMessages ?? 0,
              tone: "teal",
              href: "/admin/communication",
            },
          ]}
          profileLinks={[
            ...(session.role === "ADMIN"
              ? [
                  {
                    label: "Profile & System Settings",
                    href: "/admin/audit-settings",
                    icon: "settings" as const,
                  },
                ]
              : []),
            {
              label: "Open Staff Workbench",
              href: "/staff",
              icon: "external" as const,
            },
          ]}
        />

        <main className="flex-1 p-3 sm:p-5 lg:p-6 space-y-4 sm:space-y-5 max-w-full overflow-x-clip">
          {searchError && (
            <div className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-900 flex items-center justify-between">
              <span>{searchError}</span>
              <button type="button" onClick={() => setSearchError(null)} className="underline">
                Dismiss
              </button>
            </div>
          )}

          {searchResults && (
            <div className="bg-white rounded-lg border border-slate-200 p-4 space-y-3 shadow-xs">
              <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="text-xs font-semibold text-[#172033]">
                  Global Search Results for &ldquo;{searchResults.query}&rdquo;
                </div>
                <button
                  type="button"
                  onClick={() => setSearchResults(null)}
                  className="text-xs font-semibold text-[#64748B] hover:text-[#172033] cursor-pointer"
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
                      <div className="font-semibold text-[#142B4A]">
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
                          className="w-full text-left p-2 rounded-lg bg-[#F8FAFC] hover:bg-blue-50 border border-slate-200 cursor-pointer"
                        >
                          <div className="font-semibold text-[#142B4A]">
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
                      <div className="font-semibold text-[#142B4A]">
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
                          className="w-full text-left p-2 rounded-lg bg-[#F8FAFC] hover:bg-blue-50 border border-slate-200 cursor-pointer"
                        >
                          <div className="font-semibold text-[#142B4A]">
                            {d.department_id} • {d.department_name}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}
                  {searchResults.staff.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="font-semibold text-[#142B4A]">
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
                          className="w-full text-left p-2 rounded-lg bg-[#F8FAFC] hover:bg-blue-50 border border-slate-200 cursor-pointer"
                        >
                          <div className="font-semibold text-[#142B4A]">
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
