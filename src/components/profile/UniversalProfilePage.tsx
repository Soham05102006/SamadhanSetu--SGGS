"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  KeyRound,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { ActiveSessionsCard } from "@/components/profile/ActiveSessionsCard";
import { PasswordSecurityCard } from "@/components/profile/PasswordSecurityCard";
import { PersonalInformationCard } from "@/components/profile/PersonalInformationCard";
import { ProfileHeader } from "@/components/profile/ProfileHeader";
import { dispatchProfileAvatarUpdate } from "@/components/profile/ProfileNavAvatar";
import { ProfileOverviewCard } from "@/components/profile/ProfileOverviewCard";
import { PROFILE_COPY, type LangCode } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";
import type { StaffProfileData, StaffProfileSessionRecord } from "@/lib/types";

interface UniversalProfilePageProps {
  onLanguageSync?: (lang: LangCode) => void;
  onNameSync?: (name: string) => void;
}

export function UniversalProfilePage({
  onLanguageSync,
  onNameSync,
}: UniversalProfilePageProps) {
  const router = useRouter();
  const [lang, setLang] = usePortalLang();
  const [profile, setProfile] = useState<StaffProfileData | null>(null);
  const [sessions, setSessions] = useState<StaffProfileSessionRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [accessDeniedMsg, setAccessDeniedMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const t = PROFILE_COPY[lang];

  function notify(type: "ok" | "err", text: string) {
    setToast({ type, text });
    setTimeout(() => {
      setToast((prev) => (prev?.text === text ? null : prev));
    }, 5000);
  }

  const fetchProfile = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/profile", { cache: "no-store" });
      if (res.status === 401 || res.status === 403) {
        const data = await res.json().catch(() => ({}));
        setAccessDeniedMsg(
          data.error ?? "Citizen accounts cannot access the internal staff profile."
        );
        router.replace("/citizen");
        return;
      }
      const data = await res.json();
      if (!res.ok) {
        notify("err", data.error ?? "Failed to load profile.");
        return;
      }
      setProfile(data.profile);
      setSessions(data.sessions ?? []);
    } catch {
      notify("err", "Network error while loading profile.");
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    fetchProfile();
  }, [fetchProfile]);

  async function handleSavePersonalInfo(payload: {
    first_name: string;
    last_name: string;
    email: string;
    phone: string;
    preferred_language: LangCode;
  }) {
    const res = await fetch("/api/profile", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      const err = new Error(data.error ?? "Failed to save profile.") as Error & {
        fieldErrors?: Record<string, string>;
      };
      err.fieldErrors = data.fieldErrors;
      notify("err", err.message);
      throw err;
    }
    setProfile(data.profile);
    setLang(payload.preferred_language);
    onLanguageSync?.(payload.preferred_language);
    onNameSync?.(data.profile.full_name);
    notify("ok", "Personal information updated and saved.");
  }

  async function handleUploadAvatar(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    const res = await fetch("/api/profile/avatar", {
      method: "POST",
      body: fd,
    });
    const data = await res.json();
    if (!res.ok) {
      notify("err", data.error ?? "Failed to upload avatar.");
      throw new Error(data.error ?? "Failed to upload avatar.");
    }
    setProfile((prev) => (prev ? { ...prev, avatar_url: data.avatar_url } : prev));
    if (profile?.user_id) {
      dispatchProfileAvatarUpdate(profile.user_id, data.avatar_url);
    }
    notify("ok", "Profile picture updated.");
  }

  async function handleRemoveAvatar() {
    const res = await fetch("/api/profile/avatar", { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      notify("err", data.error ?? "Failed to remove avatar.");
      throw new Error(data.error ?? "Failed to remove avatar.");
    }
    setProfile((prev) => (prev ? { ...prev, avatar_url: null } : prev));
    if (profile?.user_id) {
      dispatchProfileAvatarUpdate(profile.user_id, null);
    }
    notify("ok", "Profile picture removed.");
  }

  async function handleUpdatePassword(payload: {
    currentPassword: string;
    newPassword: string;
    confirmPassword: string;
  }) {
    const res = await fetch("/api/profile/password", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) {
      notify("err", data.error ?? "Failed to update password.");
      throw new Error(data.error ?? "Failed to update password.");
    }
    setProfile((prev) =>
      prev
        ? {
            ...prev,
            has_password_set: true,
            must_change_password: false,
            password_updated_at: data.password_updated_at,
          }
        : prev
    );
    // Refresh active sessions list after other sessions are revoked
    const sesRes = await fetch("/api/profile/sessions", { cache: "no-store" });
    if (sesRes.ok) {
      const sesData = await sesRes.json();
      setSessions(sesData.sessions ?? []);
    }
    notify(
      "ok",
      `Password updated securely${
        data.revoked_other_sessions > 0
          ? ` and ${data.revoked_other_sessions} other session(s) signed out.`
          : "."
      }`
    );
  }

  async function handleRevokeOne(sessionId: string) {
    const res = await fetch(`/api/profile/sessions?sessionId=${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    });
    const data = await res.json();
    if (!res.ok) {
      notify("err", data.error ?? "Failed to revoke session.");
      return;
    }
    setSessions(data.sessions ?? []);
    notify("ok", "Session revoked.");
  }

  async function handleRevokeAllOthers() {
    const res = await fetch("/api/profile/sessions", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "ALL_OTHERS" }),
    });
    const data = await res.json();
    if (!res.ok) {
      notify("err", data.error ?? "Failed to revoke other sessions.");
      return;
    }
    setSessions(data.sessions ?? []);
    notify("ok", `Signed out from ${data.revokedCount ?? 0} other session(s).`);
  }

  if (accessDeniedMsg) {
    return (
      <div className="bg-white rounded-xl border border-red-200 p-8 text-center space-y-3 max-w-lg mx-auto">
        <ShieldAlert className="w-10 h-10 text-[#DC2626] mx-auto" />
        <h2 className="font-heading text-lg font-bold text-[#172B4D]">Access Denied (403)</h2>
        <p className="text-xs text-[#64748B]">{accessDeniedMsg}</p>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="space-y-5 animate-pulse" aria-label="Loading profile">
        <div className="h-20 rounded-xl bg-white border border-[#E2E8F0]" />
        <div className="h-44 rounded-xl bg-white border border-[#E2E8F0]" />
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="h-80 rounded-xl bg-white border border-[#E2E8F0]" />
          <div className="h-80 rounded-xl bg-white border border-[#E2E8F0]" />
        </div>
      </div>
    );
  }

  if (!profile) return null;

  const permEntries = [
    { key: "can_resolve_routine", label: "Resolve Routine Cases" },
    { key: "can_create_work_order", label: "Create Work Orders" },
    { key: "can_quarantine_spam", label: "Quarantine Suspected Spam" },
    { key: "can_request_info", label: "Request Citizen Info" },
    { key: "can_escalate", label: "Escalate Cases" },
    { key: "can_reassign_team", label: "Assign / Reassign Team" },
  ] as const;

  return (
    <div className="space-y-5 max-w-6xl mx-auto w-full">
      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-5 right-5 z-50 max-w-sm rounded-xl border px-4 py-3 shadow-lg flex items-center gap-2.5 text-xs font-semibold animate-fade-slide-up ${
            toast.type === "ok"
              ? "bg-white border-emerald-200 text-[#059669]"
              : "bg-white border-red-200 text-[#DC2626]"
          }`}
        >
          {toast.type === "ok" ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
          )}
          <span className="flex-1 text-[#172B4D]">{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="p-0.5 text-[#64748B] hover:text-[#172B4D] cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* A. Page Heading */}
      <ProfileHeader
        title={t.pageTitle}
        subtitle={t.pageSubtitle}
        roleLabel={profile.role_label}
        lang={lang}
        onChangeLang={(code) => {
          setLang(code);
          onLanguageSync?.(code);
        }}
      />

      {profile.read_only_supervisory && (
        <div
          role="status"
          className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs font-medium text-amber-950 flex items-start gap-2.5"
        >
          <ShieldAlert className="w-4 h-4 text-[#D97706] shrink-0 mt-0.5" aria-hidden="true" />
          <span>{t.readOnlySupervisoryNotice}</span>
        </div>
      )}

      {/* B. Large Profile Overview Card */}
      <ProfileOverviewCard
        profile={profile}
        labels={{
          overviewDesc: t.overviewDesc,
          uploadPhoto: t.uploadPhoto,
          changePhoto: t.changePhoto,
          removePhoto: t.removePhoto,
          savePhoto: t.savePhoto,
          cancelPhoto: t.cancelPhoto,
          photoHint: t.photoHint,
          deptLabel: t.deptLabel,
          empCodeLabel: t.empCodeLabel,
          positionLabel: t.positionLabel,
          memberSinceLabel: t.memberSinceLabel,
        }}
        onUploadAvatar={handleUploadAvatar}
        onRemoveAvatar={handleRemoveAvatar}
      />

      {/* C & D. Two-Column Personal Info + Password & Security */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        <PersonalInformationCard
          profile={profile}
          labels={{
            personalTitle: t.personalTitle,
            personalSubtitle: t.personalSubtitle,
            firstName: t.firstName,
            lastName: t.lastName,
            emailAddress: t.emailAddress,
            phoneNumber: t.phoneNumber,
            preferredLang: t.preferredLang,
            saveChanges: t.saveChanges,
            savingChanges: t.savingChanges,
            readOnlyNote: t.readOnlyNote,
          }}
          onSave={handleSavePersonalInfo}
        />

        <PasswordSecurityCard
          profile={profile}
          labels={{
            passwordTitle: t.passwordTitle,
            passwordSubtitle: t.passwordSubtitle,
            currentPassword: t.currentPassword,
            newPassword: t.newPassword,
            confirmPassword: t.confirmPassword,
            updatePassword: t.updatePassword,
            updatingPassword: t.updatingPassword,
            firstTimePasswordHint: t.firstTimePasswordHint,
            strengthLabel: t.strengthLabel,
          }}
          onUpdatePassword={handleUpdatePassword}
        />
      </div>

      {/* E. Active Sessions Card */}
      <ActiveSessionsCard
        sessions={sessions}
        readOnly={profile.read_only_supervisory}
        labels={{
          sessionsTitle: t.sessionsTitle,
          sessionsSubtitle: t.sessionsSubtitle,
          currentSessionBadge: t.currentSessionBadge,
          signOutOthers: t.signOutOthers,
          revokeSession: t.revokeSession,
          noOtherSessions: t.noOtherSessions,
        }}
        onRevokeOne={handleRevokeOne}
        onRevokeAllOthers={handleRevokeAllOthers}
      />

      {/* F. Additional Account Security Information & Permissions */}
      <section
        aria-label={t.securitySummaryTitle}
        className="bg-white rounded-xl border border-[#E2E8F0] p-5 sm:p-6 shadow-[0_1px_2px_rgba(20,43,73,0.04)] space-y-5"
      >
        <div className="flex items-start gap-3 border-b border-[#E2E8F0] pb-4">
          <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#142B49] flex items-center justify-center shrink-0">
            <ShieldCheck className="w-4 h-4 text-[#0D9488]" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-heading text-base font-bold text-[#172B4D]">
              {t.securitySummaryTitle}
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">
              Verified account metadata and server-enforced role privileges.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
          <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 space-y-1">
            <div className="text-[11px] font-semibold text-[#64748B] flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#2563EB]" aria-hidden="true" />
              <span>{t.lastLoginLabel}</span>
            </div>
            <div className="font-semibold text-[#172B4D] tabular-nums">
              {profile.last_login_at
                ? new Date(profile.last_login_at).toLocaleString()
                : "Current active session"}
            </div>
          </div>

          <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 space-y-1">
            <div className="text-[11px] font-semibold text-[#64748B] flex items-center gap-1.5">
              <KeyRound className="w-3.5 h-3.5 text-[#0D9488]" aria-hidden="true" />
              <span>{t.lastPasswordLabel}</span>
            </div>
            <div className="font-semibold text-[#172B4D] tabular-nums">
              {profile.password_updated_at
                ? new Date(profile.password_updated_at).toLocaleString()
                : "Not set yet"}
            </div>
          </div>

          <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 space-y-1">
            <div className="text-[11px] font-semibold text-[#64748B]">
              {t.accountStatusLabel}
            </div>
            <div className="font-semibold text-[#059669]">
              {profile.account_status} ({profile.is_active ? "Enabled" : "Disabled"})
            </div>
          </div>

          <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-3.5 space-y-1">
            <div className="text-[11px] font-semibold text-[#64748B]">
              {t.twoFactorLabel}
            </div>
            <div className="font-semibold text-[#64748B]">
              Not configured (Session RBAC active)
            </div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold text-[#172B4D]">{t.permissionsLabel}</div>
          <div className="flex flex-wrap gap-2">
            {permEntries.map((perm) => {
              const allowed = profile.permissions[perm.key];
              return (
                <span
                  key={perm.key}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium border ${
                    allowed
                      ? "bg-[#F0FDFA] text-[#0D9488] border-teal-200"
                      : "bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]"
                  }`}
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      allowed ? "bg-[#0D9488]" : "bg-[#CBD5E1]"
                    }`}
                    aria-hidden="true"
                  />
                  {perm.label}
                </span>
              );
            })}
            {profile.category_ids.length > 0 && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-md text-[11px] font-medium bg-blue-50 text-[#2563EB] border border-blue-200">
                Scoped Categories: {profile.category_ids.length}
              </span>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
