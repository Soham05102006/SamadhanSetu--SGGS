"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  Construction,
  Droplets,
  Info,
  Landmark,
  Layers,
  Loader2,
  Lock,
  Mail,
  Recycle,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  UserCheck,
  Users,
} from "lucide-react";
import { PublicFooter } from "@/components/PublicFooter";
import { PublicNavbar } from "@/components/PublicNavbar";
import { ROLE_DESCRIPTIONS } from "@/lib/navigation";
import type { DepartmentRecord, UserAccountRecord, UserRole } from "@/lib/types";

const ROLE_ORDER: Array<{
  role: UserRole;
  label: string;
  ctaLabel: string;
  badgeLabel: string;
}> = [
  {
    role: "DEPT_OFFICER",
    label: "Department Officers",
    ctaLabel: "Continue as Officer",
    badgeLabel: "Department Scope",
  },
  {
    role: "CATEGORY_OFFICER",
    label: "Category Grievance Officers",
    ctaLabel: "Continue as Category Officer",
    badgeLabel: "Category Scope",
  },
  {
    role: "ADMIN",
    label: "System Administration",
    ctaLabel: "Continue as Admin",
    badgeLabel: "System Oversight",
  },
  {
    role: "CITIZEN",
    label: "Citizen Portal (Demo)",
    ctaLabel: "Continue as Citizen",
    badgeLabel: "Public Access",
  },
];

function getDepartmentIcon(departmentId?: string) {
  switch (departmentId) {
    case "D001":
      return Construction;
    case "D002":
      return Droplets;
    case "D003":
      return Recycle;
    default:
      return Building2;
  }
}

function getRoleIcon(role: UserRole, departmentId?: string) {
  if (role === "DEPT_OFFICER") return getDepartmentIcon(departmentId);
  if (role === "CATEGORY_OFFICER") return Layers;
  if (role === "ADMIN") return Shield;
  return Users;
}

function parseOfficerIdentity(fullName: string, role: UserRole): {
  displayName: string;
  designation: string;
} {
  const clean = fullName.replace(/\s*\(Demo\)\s*/gi, "").trim();
  const parts = clean.split(/\s*[—–-]\s*/);
  if (parts.length >= 2) {
    return {
      displayName: parts[0].trim(),
      designation: parts.slice(1).join(" — ").trim(),
    };
  }
  const fallbackDesignation =
    role === "DEPT_OFFICER"
      ? "Department Officer"
      : role === "CATEGORY_OFFICER"
        ? "Category Grievance Officer"
        : role === "ADMIN"
          ? "System Administrator"
          : "Citizen Account";
  return { displayName: clean, designation: fallbackDesignation };
}

export default function LoginPage() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<UserAccountRecord[]>([]);
  const [departments, setDepartments] = useState<DepartmentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [signingInId, setSigningInId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [roleFilter, setRoleFilter] = useState<"ALL" | UserRole>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  async function fetchAccounts() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/meta");
      if (!res.ok) throw new Error("Failed to load accounts");
      const data = await res.json();
      setAccounts(data.accounts ?? []);
      setDepartments(data.departments ?? []);
    } catch {
      setError("Unable to load synthetic demo accounts from the server.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchAccounts();
  }, []);

  const departmentMap = useMemo(() => {
    const map = new Map<string, DepartmentRecord>();
    for (const d of departments) {
      map.set(d.department_id, d);
    }
    return map;
  }, [departments]);

  const filteredSections = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ROLE_ORDER.filter((r) => roleFilter === "ALL" || r.role === roleFilter)
      .map((section) => {
        const items = accounts.filter((acc) => {
          if (acc.role !== section.role) return false;
          if (!q) return true;
          const deptNames = acc.departmentIds
            .map((id) => departmentMap.get(id)?.department_name ?? "")
            .join(" ");
          return (
            acc.full_name.toLowerCase().includes(q) ||
            acc.email_demo.toLowerCase().includes(q) ||
            acc.departmentIds.join(" ").toLowerCase().includes(q) ||
            acc.categoryIds.join(" ").toLowerCase().includes(q) ||
            deptNames.toLowerCase().includes(q)
          );
        });
        return { ...section, items };
      })
      .filter((s) => s.items.length > 0);
  }, [accounts, roleFilter, searchQuery, departmentMap]);

  async function signInAs(account: UserAccountRecord) {
    setError(null);
    setSigningInId(account.user_id);
    try {
      const res = await fetch("/api/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: account.user_id }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Failed to start demo session.");
        return;
      }
      if (account.role === "CITIZEN") {
        router.push("/citizen");
      } else if (account.role === "ADMIN") {
        router.push("/admin");
      } else {
        router.push("/staff");
      }
      router.refresh();
    } catch {
      setError("Network error while signing in. Please try again.");
    } finally {
      setSigningInId(null);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F8FAFC] text-[#172B4D]">
      <PublicNavbar activePath="login" />

      <main className="relative flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs font-medium text-[#64748B]">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#E2E8F0] text-[#142B49] font-semibold shadow-[0_1px_2px_rgba(20,43,73,0.04)]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#0D9488]" aria-hidden="true" />
              Role-Based Access Gateway
            </span>
            <span className="hidden sm:inline">•</span>
            <span className="hidden sm:inline">Server-Enforced SQLite RBAC</span>
          </div>

          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#E2E8F0] text-xs font-semibold text-[#142B49] hover:bg-[#EFF6FF] hover:border-[#2563EB]/35 transition-all"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Homepage</span>
          </Link>
        </div>

        {/* Enterprise Welcome Banner */}
        <section
          aria-label="Officer Welcome"
          className="bg-white rounded-xl border border-[#E2E8F0] shadow-[0_1px_2px_rgba(20,43,73,0.04)] overflow-hidden"
        >
          <div className="h-1 bg-[#142B49] w-full flex">
            <div className="h-full w-28 bg-[#2563EB]" aria-hidden="true" />
            <div className="h-full w-16 bg-[#0D9488]" aria-hidden="true" />
          </div>

          <div className="p-6 sm:p-8 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-start gap-4 max-w-2xl">
              <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-2xl bg-[#142B49] text-white flex items-center justify-center shrink-0 shadow-sm">
                <Landmark className="w-6 h-6 sm:w-7 sm:h-7 text-[#5EEAD4]" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <div className="text-[11px] font-bold uppercase tracking-wider text-[#2563EB]">
                  SamadhanSetu Administrative Portal
                </div>
                <h1 className="text-2xl sm:text-3xl font-bold text-[#142B49] tracking-tight">
                  Welcome Back, Officer
                </h1>
                <p className="text-sm text-[#64748B] leading-relaxed">
                  Access your departmental, category, or executive oversight workspace to review and resolve citizen grievances.
                </p>
              </div>
            </div>

            <div className="lg:max-w-sm w-full rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] p-4 flex items-start gap-3">
              <div className="w-8 h-8 rounded-xl bg-[#EFF6FF] border border-blue-200/70 text-[#2563EB] flex items-center justify-center shrink-0 mt-0.5">
                <Lock className="w-4 h-4" aria-hidden="true" />
              </div>
              <div className="text-xs space-y-1">
                <div className="font-bold text-[#142B49] flex items-center gap-1.5">
                  <span>Synthetic Demo Authentication</span>
                </div>
                <p className="text-[#64748B] leading-relaxed">
                  Select a demo role below to start an authenticated session via <code className="text-[#142B49]">/api/session</code>. Permissions &amp; department scopes are enforced server-side.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Filter & Search Bar */}
        <section
          aria-label="Filter staff accounts"
          className="bg-white rounded-2xl border border-[#E2E8F0] p-4 shadow-[0_2px_10px_-3px_rgba(23,45,73,0.05)] flex flex-col md:flex-row md:items-center justify-between gap-3"
        >
          <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Filter by role">
            <button
              type="button"
              role="tab"
              aria-selected={roleFilter === "ALL"}
              onClick={() => setRoleFilter("ALL")}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                roleFilter === "ALL"
                  ? "bg-[#142B49] text-white shadow-xs"
                  : "bg-[#F8FAFC] text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#172B4D]"
              }`}
            >
              All Accounts ({accounts.length})
            </button>
            {ROLE_ORDER.map((r) => {
              const count = accounts.filter((a) => a.role === r.role).length;
              if (count === 0) return null;
              const active = roleFilter === r.role;
              return (
                <button
                  key={r.role}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setRoleFilter(r.role)}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                    active
                      ? "bg-[#142B49] text-white shadow-xs"
                      : "bg-[#F8FAFC] text-[#64748B] hover:bg-[#F1F5F9] hover:text-[#172B4D]"
                  }`}
                >
                  {r.label} ({count})
                </button>
              );
            })}
          </div>

          <div className="relative w-full md:w-72">
            <Search
              className="w-4 h-4 text-[#64748B] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search officer, email, or dept..."
              aria-label="Search accounts"
              className="w-full rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] pl-9 pr-3 py-2 text-xs text-[#172B4D] placeholder:text-[#64748B] focus:bg-white focus:border-[#2563EB] focus:outline-none"
            />
          </div>
        </section>

        {error && (
          <div
            role="alert"
            className="bg-rose-50 border border-rose-200 text-rose-900 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-sm"
          >
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-5 h-5 text-rose-700 shrink-0" aria-hidden="true" />
              <span className="font-medium">{error}</span>
            </div>
            <button
              type="button"
              onClick={fetchAccounts}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-rose-200 text-xs font-semibold text-rose-800 hover:bg-rose-100 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Retry
            </button>
          </div>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" aria-label="Loading accounts">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="bg-white rounded-2xl border border-[#E2E8F0] p-5 space-y-4 animate-pulse"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#F8FAFC]" />
                  <div className="space-y-2 flex-1">
                    <div className="h-4 w-32 rounded bg-[#F8FAFC]" />
                    <div className="h-3 w-24 rounded bg-[#F8FAFC]" />
                  </div>
                </div>
                <div className="h-14 rounded-xl bg-[#F8FAFC]" />
                <div className="h-10 rounded-xl bg-[#F8FAFC]" />
              </div>
            ))}
          </div>
        ) : filteredSections.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#E2E8F0] p-10 text-center space-y-3">
            <div className="mx-auto w-12 h-12 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] flex items-center justify-center text-[#142B49]">
              <UserCheck className="w-6 h-6" aria-hidden="true" />
            </div>
            <h2 className="text-base font-bold text-[#172B4D]">No matching accounts found</h2>
            <p className="text-xs text-[#64748B] max-w-md mx-auto">
              No synthetic demo accounts matched your current role filter or search query.
            </p>
            <button
              type="button"
              onClick={() => {
                setRoleFilter("ALL");
                setSearchQuery("");
              }}
              className="px-4 py-2 rounded-xl bg-[#142B49] hover:bg-[#2563EB] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="space-y-7">
            {filteredSections.map((section) => (
              <section key={section.role} aria-label={section.label} className="space-y-3.5">
                <div className="px-1">
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-base sm:text-lg font-bold text-[#142B49]">
                      {section.label}
                    </h2>
                    <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#EFF6FF] border border-blue-200/70 text-[#2563EB]">
                      {section.badgeLabel}
                    </span>
                  </div>
                  <p className="text-xs text-[#64748B] mt-0.5 max-w-3xl">
                    {ROLE_DESCRIPTIONS[section.role]}
                  </p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {section.items.map((acc) => {
                    const primaryDeptId = acc.departmentIds[0];
                    const deptInfo = primaryDeptId
                      ? departmentMap.get(primaryDeptId)
                      : undefined;
                    const Icon = getRoleIcon(acc.role, primaryDeptId);
                    const { displayName, designation } = parseOfficerIdentity(
                      acc.full_name,
                      acc.role
                    );
                    const isSigningThis = signingInId === acc.user_id;

                    return (
                      <article
                        key={acc.user_id}
                        className="group bg-white rounded-2xl border border-[#E2E8F0] p-5 shadow-[0_1px_2px_rgba(20,43,73,0.04)] ss-card-hover flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-3.5">
                          <div className="flex items-start justify-between gap-3">
                            <div className="flex items-start gap-3 min-w-0">
                              <div className="w-10 h-10 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-[#142B49] group-hover:bg-[#142B49] group-hover:text-white transition-colors flex items-center justify-center shrink-0">
                                <Icon className="w-5 h-5" aria-hidden="true" />
                              </div>
                              <div className="min-w-0">
                                <h3 className="text-sm sm:text-base font-bold text-[#172B4D] leading-snug truncate">
                                  {displayName}
                                </h3>
                                <p className="text-xs font-medium text-[#2563EB] truncate">
                                  {designation}
                                </p>
                              </div>
                            </div>

                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border shrink-0 ${
                                acc.is_active
                                  ? "bg-[#F0FDFA] text-[#0D9488] border-[#0D9488]/25"
                                  : "bg-slate-100 text-slate-600 border-[#E2E8F0]"
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  acc.is_active ? "bg-[#0D9488]" : "bg-slate-400"
                                }`}
                                aria-hidden="true"
                              />
                              {acc.is_active ? "Active" : "Inactive"}
                            </span>
                          </div>

                          <div className="rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 space-y-2 text-xs">
                            <div className="flex items-center gap-2 text-[#334155] min-w-0">
                              <Mail
                                className="w-3.5 h-3.5 text-[#64748B] shrink-0"
                                aria-hidden="true"
                              />
                              <span className="font-mono text-[11px] truncate">
                                {acc.email_demo}
                              </span>
                            </div>

                            {acc.departmentIds.length > 0 && (
                              <div className="pt-1.5 border-t border-[#E2E8F0] space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[11px] font-semibold text-[#64748B]">
                                    Department
                                  </span>
                                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-md bg-white border border-[#E2E8F0] text-[#142B49]">
                                    {acc.departmentIds.join(", ")}
                                  </span>
                                </div>
                                {deptInfo?.department_name && (
                                  <div className="text-xs font-semibold text-[#172B4D] truncate">
                                    {deptInfo.department_name}
                                  </div>
                                )}
                              </div>
                            )}

                            {acc.categoryIds.length > 0 && (
                              <div className="pt-1.5 border-t border-[#E2E8F0]">
                                <div className="text-[11px] font-semibold text-[#64748B] mb-0.5">
                                  Assigned Categories ({acc.categoryIds.length})
                                </div>
                                <div className="font-mono text-[11px] text-[#142B49] line-clamp-2">
                                  {acc.categoryIds.join(", ")}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        <button
                          type="button"
                          disabled={signingInId !== null}
                          onClick={() => signInAs(acc)}
                          className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#142B49] hover:bg-[#2563EB] text-white text-xs sm:text-sm font-semibold transition-all disabled:opacity-55 cursor-pointer shadow-[0_1px_2px_rgba(20,43,73,0.04)]"
                        >
                          {isSigningThis ? (
                            <>
                              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                              <span>Opening Workspace...</span>
                            </>
                          ) : (
                            <>
                              <span>{section.ctaLabel}</span>
                              <ArrowRight className="w-4 h-4" aria-hidden="true" />
                            </>
                          )}
                        </button>
                      </article>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        )}

        <div className="rounded-2xl bg-white border border-[#E2E8F0] p-4 flex items-center gap-3 text-xs text-[#64748B] shadow-[0_1px_2px_rgba(20,43,73,0.04)]">
          <Info className="w-4 h-4 text-[#2563EB] shrink-0" aria-hidden="true" />
          <span>
            Privacy Notice: Sensitive and identity-protected cases enforce automatic citizen identity masking across staff queues and district maps.
          </span>
        </div>
      </main>

      <PublicFooter />
    </div>
  );
}
