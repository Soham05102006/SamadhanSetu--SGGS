"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Info, Lock, Save, UserCheck } from "lucide-react";
import type { LangCode } from "@/lib/i18n";

interface AdminProfileData {
  user_id: string;
  email_demo: string;
  full_name: string;
  role: string;
  preferred_language: string;
  is_active: boolean;
  created_at: string;
  is_demo: boolean;
  auth_mode: string;
}

export function AdminProfilePanel({
  onLanguageSync,
  onNameSync,
}: {
  onLanguageSync?: (lang: LangCode) => void;
  onNameSync?: (name: string) => void;
}) {
  const [profile, setProfile] = useState<AdminProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [fullName, setFullName] = useState("");
  const [preferredLang, setPreferredLang] = useState<LangCode>("en");
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await fetch("/api/admin/profile");
        const data = await res.json();
        if (!active) return;
        if (!res.ok) {
          setMsg({ type: "err", text: data.error || "Unable to load Admin profile." });
        } else if (data.profile) {
          setProfile(data.profile);
          setFullName(data.profile.full_name);
          const l = data.profile.preferred_language as LangCode;
          setPreferredLang(l === "hi" || l === "mr" ? l : "en");
        }
      } catch {
        if (active) setMsg({ type: "err", text: "Network error loading Admin profile." });
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName,
          preferred_language: preferredLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Failed to save profile." });
      } else {
        setProfile(data.profile);
        setFullName(data.profile.full_name);
        const l = data.profile.preferred_language as LangCode;
        setPreferredLang(l === "hi" || l === "mr" ? l : "en");
        onLanguageSync?.(l === "hi" || l === "mr" ? l : "en");
        onNameSync?.(data.profile.full_name);
        setMsg({ type: "ok", text: "Profile updated and recorded in System Audit Activity." });
      }
    } catch {
      setMsg({ type: "err", text: "Network error while saving profile." });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="bg-white rounded-xl border border-[#cde4d8] p-6 text-sm text-[#527061]">
        Loading Admin profile...
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="bg-rose-50 rounded-xl border border-rose-200 p-5 text-xs text-rose-900">
        {msg?.text ?? "Admin profile unavailable."}
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
      <form
        onSubmit={handleSave}
        className="lg:col-span-7 bg-white rounded-xl border border-[#cde4d8] p-5 space-y-4"
      >
        <div className="flex items-center justify-between border-b border-[#e8f5ee] pb-3">
          <div>
            <h2 className="text-[15px] font-semibold text-[#102a1e] flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-[#143d2b]" />
              Editable Profile &amp; Preferences
            </h2>
            <p className="text-xs text-[#527061] mt-0.5">
              Changes are validated on the server, persisted in SQLite, and audited.
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-[#e8f5ee] text-[#143d2b] border border-[#cde4d8] text-[11px] font-semibold">
            Synthetic Demo Auth
          </span>
        </div>

        <div className="space-y-3">
          <div>
            <label htmlFor="admin-profile-name" className="block text-xs font-semibold text-[#102a1e] mb-1">
              Display Name
            </label>
            <input
              id="admin-profile-name"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="h-9 w-full rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-3 text-[13px] text-[#102a1e]"
            />
          </div>

          <div>
            <label htmlFor="admin-profile-lang" className="block text-xs font-semibold text-[#102a1e] mb-1">
              Preferred Portal Language
            </label>
            <select
              id="admin-profile-lang"
              value={preferredLang}
              onChange={(e) => setPreferredLang(e.target.value as LangCode)}
              className="h-9 w-full sm:w-64 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-3 text-[13px] text-[#102a1e]"
            >
              <option value="en">English (en)</option>
              <option value="hi">हिन्दी / Hindi (hi)</option>
              <option value="mr">मराठी / Marathi (mr)</option>
            </select>
          </div>
        </div>

        {msg && (
          <div
            className={`px-3.5 py-2.5 rounded-[10px] border text-xs flex items-center gap-2 ${
              msg.type === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-rose-50 border-rose-200 text-rose-900"
            }`}
          >
            {msg.type === "ok" && <CheckCircle2 className="w-4 h-4 shrink-0" />}
            <span>{msg.text}</span>
          </div>
        )}

        <div className="pt-2 flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="h-9 inline-flex items-center gap-1.5 px-4 rounded-[10px] bg-[#143d2b] hover:bg-[#1b4d36] text-white text-xs font-semibold disabled:opacity-50 transition"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? "Saving..." : "Save Profile"}
          </button>
        </div>
      </form>

      <div className="lg:col-span-5 bg-white rounded-xl border border-[#cde4d8] p-5 space-y-4">
        <div className="flex items-center gap-2 text-[15px] font-semibold text-[#102a1e] border-b border-[#e8f5ee] pb-3">
          <Lock className="w-4 h-4 text-[#143d2b]" />
          Read-Only Account &amp; Session Details
        </div>

        <dl className="space-y-2.5 text-xs">
          <div className="flex justify-between gap-2">
            <dt className="text-[#527061]">Account ID</dt>
            <dd className="font-semibold text-[#102a1e] tabular-nums">{profile.user_id}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#527061]">Role</dt>
            <dd className="font-semibold text-[#143d2b]">{profile.role}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#527061]">Demo Email</dt>
            <dd className="font-medium text-[#102a1e]">{profile.email_demo}</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#527061]">Session Mode</dt>
            <dd className="font-medium text-[#102a1e]">Hackathon Demo Auth</dd>
          </div>
          <div className="flex justify-between gap-2">
            <dt className="text-[#527061]">Created</dt>
            <dd className="text-[#527061] tabular-nums">
              {new Date(profile.created_at).toLocaleDateString()}
            </dd>
          </div>
        </dl>

        <div className="rounded-[10px] bg-[#f4f9f6] border border-[#cde4d8] p-3 text-[11px] text-[#2f4f3f] flex items-start gap-2">
          <Info className="w-4 h-4 text-[#143d2b] shrink-0 mt-0.5" />
          <div>
            <strong>Why are password &amp; alert channels read-only?</strong> SamadhanSetu uses synthetic demo authentication without production SSO, passwords, or outbound email/SMS gateways.
          </div>
        </div>
      </div>
    </div>
  );
}

