"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Loader2, LogOut, ShieldAlert } from "lucide-react";

export default function MandatoryChangePasswordPage() {
  const router = useRouter();
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }
    setBusy(true);
    try {
      const res = await fetch("/api/profile/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword, confirmPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error ?? "Failed to update password.");
        return;
      }
      const role = data.session?.role;
      if (role === "ADMIN") router.push("/admin");
      else if (role === "DEPT_STAFF") router.push("/field-staff");
      else router.push("/staff");
    } catch {
      setError("Network error updating password.");
    } finally {
      setBusy(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/session", { method: "DELETE" });
    router.push("/login");
  }

  return (
    <main className="min-h-screen bg-[#FAF5EF] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-[#E5D6C6] shadow-sm p-6 space-y-5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 border border-amber-200 text-amber-800 flex items-center justify-center shrink-0">
            <ShieldAlert className="w-5 h-5" />
          </div>
          <div>
            <h1 className="font-serif text-lg font-bold text-[#15110E]">
              Mandatory Password Change
            </h1>
            <p className="text-xs text-[#6B615A] mt-0.5">
              Your account is using a one-time temporary password. You must set a personal password before accessing your portal.
            </p>
          </div>
        </div>

        {error && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5 text-xs">
          <div>
            <label className="block font-semibold text-[#2B2420] mb-1">
              Temporary / Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full h-10 rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#2B2420] mb-1">
              New Personal Password (min 8 chars, mixed case, number &amp; symbol)
            </label>
            <input
              type="password"
              required
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full h-10 rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] px-3 text-sm"
            />
          </div>
          <div>
            <label className="block font-semibold text-[#2B2420] mb-1">
              Confirm New Password
            </label>
            <input
              type="password"
              required
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full h-10 rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] px-3 text-sm"
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full h-10 rounded-lg bg-[#142B49] hover:bg-[#1D3B63] text-white font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <KeyRound className="w-4 h-4" />}
            Update Password &amp; Continue
          </button>
        </form>

        <button
          type="button"
          onClick={() => void handleLogout()}
          className="w-full h-9 rounded-lg border border-[#E5D6C6] text-xs font-semibold text-[#6B615A] hover:bg-[#FBF4EC] inline-flex items-center justify-center gap-1.5"
        >
          <LogOut className="w-3.5 h-3.5" />
          Sign Out
        </button>
      </div>
    </main>
  );
}
