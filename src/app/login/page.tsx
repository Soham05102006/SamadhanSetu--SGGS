"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, ShieldAlert, UserCheck } from "lucide-react";
import { PublicFooter } from "@/components/PublicFooter";
import { PublicNavbar } from "@/components/PublicNavbar";
import { ROLE_DESCRIPTIONS } from "@/lib/navigation";
import type { UserAccountRecord, UserRole } from "@/lib/types";

const ROLE_ORDER: Array<{ role: UserRole; label: string }> = [
  { role: "CITIZEN", label: "Citizen" },
  { role: "DEPT_OFFICER", label: "Department Officer" },
  { role: "CATEGORY_OFFICER", label: "Category Grievance Officer" },
  { role: "ADMIN", label: "Admin" },
];

export default function LoginPage() {
  const router = useRouter();
  const [accounts, setAccounts] = useState<UserAccountRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [signingInId, setSigningInId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/meta")
      .then((r) => r.json())
      .then((data) => setAccounts(data.accounts ?? []))
      .catch(() => setError("Unable to load synthetic demo accounts."))
      .finally(() => setLoading(false));
  }, []);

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
    } catch {
      setError("Network error while signing in.");
    } finally {
      setSigningInId(null);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f9f6]">
      <PublicNavbar activePath="login" />

      <main className="max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 flex-1 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#102a1e]">
              Sign in to SamadhanSetu
            </h1>
            <p className="text-sm text-[#2f4f3f] mt-1">
              Select a synthetic demo role to open your Citizen or Staff workspace.
            </p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-[#cde4d8] text-xs font-semibold text-[#143d2b] hover:bg-[#e8f5ee]"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Return to Public Homepage
          </Link>
        </div>

        {/* Explicit Hackathon Demo Notice */}
        <div className="bg-amber-50 border border-amber-300 rounded-2xl p-4 flex items-start gap-3 text-xs sm:text-sm text-amber-950">
          <ShieldAlert className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
          <div>
            <div className="font-bold">
              Hackathon demo sign-in — accounts are synthetic; production authentication is not configured.
            </div>
            <p className="text-xs text-amber-900 mt-1">
              Role permissions, department scopes, and category assignments are still enforced server-side from SQLite on every API request.
            </p>
          </div>
        </div>

        {error && (
          <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-4 text-sm">
            {error}
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-2xl border border-[#cde4d8] p-8 text-center text-sm text-[#527061]">
            Loading demo accounts...
          </div>
        ) : (
          <div className="space-y-5">
            {ROLE_ORDER.map(({ role, label }) => {
              const roleAccounts = accounts.filter((a) => a.role === role);
              if (roleAccounts.length === 0) return null;

              return (
                <section
                  key={role}
                  className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3"
                >
                  <div>
                    <h2 className="text-base font-bold text-[#143d2b] flex items-center gap-2">
                      <UserCheck className="w-4 h-4" />
                      {label}
                    </h2>
                    <p className="text-xs text-[#527061] mt-0.5">{ROLE_DESCRIPTIONS[role]}</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {roleAccounts.map((acc) => (
                      <div
                        key={acc.user_id}
                        className="rounded-xl bg-[#f4f9f6] border border-[#cde4d8] p-4 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="text-sm font-bold text-[#102a1e]">{acc.full_name}</div>
                          <div className="text-[11px] text-[#527061]">{acc.email_demo}</div>
                          {acc.departmentIds.length > 0 && (
                            <div className="text-[11px] text-[#2f4f3f]">
                              <strong>Departments:</strong> {acc.departmentIds.join(", ")}
                            </div>
                          )}
                          {acc.categoryIds.length > 0 && (
                            <div className="text-[11px] text-[#2f4f3f] line-clamp-2">
                              <strong>Categories:</strong> {acc.categoryIds.join(", ")}
                            </div>
                          )}
                        </div>
                        <button
                          type="button"
                          disabled={signingInId !== null}
                          onClick={() => signInAs(acc)}
                          className="w-full inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-xs font-semibold transition disabled:opacity-50"
                        >
                          {signingInId === acc.user_id ? "Signing in..." : `Continue as ${label}`}
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </main>

      <PublicFooter />
    </div>
  );
}

