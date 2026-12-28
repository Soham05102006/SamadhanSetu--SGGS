"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  FilePlus2,
  Globe,
  Inbox,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  MessageSquareText,
  Phone,
  Save,
  Search,
  ShieldCheck,
  User,
  X,
} from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import {
  ComplaintDetailDashboard,
  ComplaintDetailSkeleton,
  type TrackedCaseData,
} from "@/components/citizen/ComplaintDetailDashboard";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingNavbar } from "@/components/landing/LandingNavbar";
import { UI_COPY, type LangCode } from "@/lib/i18n";
import { scrollElementIntoMobileView } from "@/lib/use-mobile-scroll";
import { usePortalLang } from "@/lib/use-portal-lang";
import { usePortalSession } from "@/lib/use-portal-session";
import type { CitizenProfilePayload } from "@/lib/citizen-profile-service";
import type { DepartmentRecord, PriorityLevel, SessionContext } from "@/lib/types";

interface CitizenProfileInfo {
  userId: string;
  email: string;
  fullName: string;
  mobile: string;
  taluka: string;
  preferredLanguage: LangCode;
  verificationStatus: string;
  accountStatus: string;
  lastLoginAt: string | null;
  createdAt: string;
}

interface CitizenDashboardComplaint {
  grievance_id: string;
  category_id: string;
  category: string;
  subcategory: string;
  department_id: string;
  department_name: string;
  broad_location_taluka: string;
  broad_location_locality: string;
  submission_date: string;
  resolution_date: string | null;
  status: string;
  priority: PriorityLevel;
  sla_days: number;
  complaint_text: string;
  resolution_text: string | null;
  updated_at: string;
  open_info_requests: number;
  latestUpdate: {
    action: string;
    actorName: string;
    actorRole: string;
    explanation: string;
    createdAt: string;
  } | null;
}

export function CitizenProfileDashboard({
  initialSession,
  departments,
  talukas,
  initialProfileData = null,
}: {
  initialSession: SessionContext;
  departments: DepartmentRecord[];
  talukas: string[];
  initialProfileData?: CitizenProfilePayload | null;
}) {
  const [lang, setLang] = usePortalLang();
  const { session, logout, refreshSession } = usePortalSession(initialSession);
  const t = UI_COPY[lang];

  const [loading, setLoading] = useState(!initialProfileData);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [profile, setProfile] = useState<CitizenProfileInfo | null>(
    initialProfileData?.profile ?? null
  );
  const [complaints, setComplaints] = useState<CitizenDashboardComplaint[]>(
    (initialProfileData?.complaints as CitizenDashboardComplaint[] | undefined) ?? []
  );

  // Edit profile state
  const [editingProfile, setEditingProfile] = useState(false);
  const [editName, setEditName] = useState(initialProfileData?.profile.fullName ?? "");
  const [editMobile, setEditMobile] = useState(initialProfileData?.profile.mobile ?? "");
  const [editTaluka, setEditTaluka] = useState(initialProfileData?.profile.taluka ?? "Nanded");
  const [editLang, setEditLang] = useState<LangCode>(
    initialProfileData?.profile.preferredLanguage ?? "en"
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Dashboard filters
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  // Own-complaint tracker state
  const [trackIdInput, setTrackIdInput] = useState("");
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackedCase, setTrackedCase] = useState<TrackedCaseData | null>(null);
  const [infoResponseText, setInfoResponseText] = useState<Record<string, string>>({});
  const [disputeReason, setDisputeReason] = useState("");
  const [disputeMsg, setDisputeMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<{ type: "success" | "info" | "error"; message: string } | null>(
    null
  );
  const detailRef = useRef<HTMLDivElement | null>(null);
  const complaintsListRef = useRef<HTMLElement | null>(null);
  const pendingMobileScrollRef = useRef(false);

  const notify = useCallback((type: "success" | "info" | "error", message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await fetch("/api/citizen/profile", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        setLoadError(data.error ?? "Unable to load citizen profile.");
        return;
      }
      setProfile(data.profile);
      setComplaints(data.complaints ?? []);
      setEditName(data.profile.fullName ?? "");
      setEditMobile(data.profile.mobile ?? "");
      setEditTaluka(data.profile.taluka ?? "Nanded");
      setEditLang(data.profile.preferredLanguage ?? "en");
    } catch {
      setLoadError("Network error while loading your citizen dashboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!initialProfileData) {
      loadDashboard();
    }
  }, [initialProfileData, loadDashboard]);

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setProfileMsg(null);
    setSavingProfile(true);
    try {
      const res = await fetch("/api/citizen/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: editName.trim(),
          mobile: editMobile.trim(),
          taluka: editTaluka,
          preferredLanguage: editLang,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setProfileMsg({ type: "err", text: data.error ?? "Failed to update profile." });
        return;
      }
      setProfileMsg({ type: "ok", text: "Profile updated successfully." });
      setEditingProfile(false);
      await Promise.all([loadDashboard(), refreshSession()]);
    } catch {
      setProfileMsg({ type: "err", text: "Network error while saving profile." });
    } finally {
      setSavingProfile(false);
    }
  }

  async function lookupOwnComplaint(idToLookup: string) {
    let cleanId = idToLookup.trim().toUpperCase().replace(/\s+/g, "-");
    if (/^\d+$/.test(cleanId)) {
      cleanId = `GRV-${cleanId.padStart(5, "0")}`;
    } else if (/^GRV\d+$/.test(cleanId)) {
      cleanId = `GRV-${cleanId.slice(3).padStart(5, "0")}`;
    }
    if (!cleanId) return;

    setTrackIdInput(cleanId);
    setTrackError(null);
    setDisputeMsg(null);
    setTracking(true);
    try {
      const res = await fetch(`/api/grievances/${encodeURIComponent(cleanId)}`);
      const data = await res.json();
      if (!res.ok) {
        setTrackedCase(null);
        const msg = data.error ?? "Unable to load complaint.";
        setTrackError(msg);
        notify("error", msg);
      } else {
        setTrackedCase(data);
        pendingMobileScrollRef.current = true;
      }
    } catch {
      setTrackError("Network error while loading complaint details.");
    } finally {
      setTracking(false);
    }
  }

  useEffect(() => {
    if (!tracking && trackedCase && pendingMobileScrollRef.current) {
      pendingMobileScrollRef.current = false;
      scrollElementIntoMobileView(detailRef.current);
    }
  }, [tracking, trackedCase]);

  async function handleRespondInfo(requestId: string) {
    if (!trackedCase) return;
    const text = infoResponseText[requestId]?.trim();
    if (!text) return;

    const res = await fetch(
      `/api/grievances/${encodeURIComponent(trackedCase.grievance.grievance_id)}/respond`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ requestId, responseText: text }),
      }
    );
    if (res.ok) {
      setInfoResponseText((prev) => ({ ...prev, [requestId]: "" }));
      notify("success", "Your information response was recorded.");
      await Promise.all([
        lookupOwnComplaint(trackedCase.grievance.grievance_id),
        loadDashboard(),
      ]);
    } else {
      const err = await res.json().catch(() => ({}));
      notify("error", err.error ?? "Unable to send your response.");
    }
  }

  async function handleDisputeOrReopen(action: "CITIZEN_DISPUTE" | "CITIZEN_REOPEN") {
    if (!trackedCase || !disputeReason.trim()) return;
    setDisputeMsg(null);
    const res = await fetch(
      `/api/grievances/${encodeURIComponent(trackedCase.grievance.grievance_id)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, note: disputeReason.trim() }),
      }
    );
    const data = await res.json();
    if (res.ok) {
      setDisputeReason("");
      const msg =
        action === "CITIZEN_DISPUTE"
          ? "Decision disputed and escalated for Category Grievance Officer review."
          : "Reopening requested and escalated for Category Grievance Officer review.";
      setDisputeMsg(msg);
      notify("info", msg);
      await Promise.all([
        lookupOwnComplaint(trackedCase.grievance.grievance_id),
        loadDashboard(),
      ]);
    } else {
      const errMsg = data.error ?? "Unable to submit request.";
      setDisputeMsg(errMsg);
      notify("error", errMsg);
    }
  }

  const metrics = useMemo(() => {
    let resolved = 0;
    let actionNeeded = 0;
    for (const c of complaints) {
      if (c.status === "Resolved" || c.status === "Closed") resolved += 1;
      if (c.status === "Needs Info" || c.open_info_requests > 0) actionNeeded += 1;
    }
    return {
      total: complaints.length,
      active: complaints.length - resolved,
      resolved,
      actionNeeded,
    };
  }, [complaints]);

  const statusOptions = useMemo(() => {
    const s = new Set<string>();
    for (const c of complaints) s.add(c.status);
    return Array.from(s).sort();
  }, [complaints]);

  const filteredComplaints = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return complaints.filter((c) => {
      if (statusFilter === "ACTIVE_GROUP") {
        if (["Resolved", "Closed"].includes(c.status)) return false;
      } else if (statusFilter === "RESOLVED_GROUP") {
        if (!["Resolved", "Closed"].includes(c.status)) return false;
      } else if (statusFilter === "ACTION_NEEDED") {
        if (c.open_info_requests <= 0 && c.status !== "Needs Info") return false;
      } else if (statusFilter !== "ALL" && c.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.grievance_id.toLowerCase().includes(q) ||
        c.subcategory.toLowerCase().includes(q) ||
        c.department_name.toLowerCase().includes(q) ||
        c.complaint_text.toLowerCase().includes(q)
      );
    });
  }, [complaints, searchQuery, statusFilter]);

  const langLabel = (code: LangCode) =>
    code === "hi" ? "हिंदी (Hindi)" : code === "mr" ? "मराठी (Marathi)" : "English";

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-[#FDF8F3] to-[#FAEFE4] text-[#15110E] font-sans antialiased">
      <LandingNavbar
        activePath="profile"
        lang={lang}
        onChangeLang={setLang}
        initialSession={session}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm rounded-lg border px-4 py-3 shadow-lg flex items-center gap-2.5 text-xs sm:text-sm font-semibold bg-[#1B1612] text-white border-[#2E2620]"
        >
          {toast.type === "error" ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 text-[#5EEAD4] shrink-0" />
          )}
          <span>{toast.message}</span>
        </div>
      )}

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 flex-1 overflow-x-hidden">
        {/* Top Citizen Identity & Profile Card */}
        <section className="rounded-[20px] border border-[#E9DDD0] bg-[#FFFDFB] p-6 sm:p-8 shadow-[0_10px_30px_rgba(120,80,40,0.08)] space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-start gap-4">
              <div className="w-14 h-14 rounded-2xl bg-[#173B5E] text-white flex items-center justify-center shrink-0 text-xl font-bold shadow-xs">
                {(profile?.fullName || session.actorName || "C").charAt(0).toUpperCase()}
              </div>
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-serif text-2xl sm:text-3xl font-bold text-[#15110E]">
                    {profile?.fullName ?? session.actorName}
                  </h1>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E3EFE6] text-[#2F6B4F] border border-[#CBE0D1] text-[11px] font-semibold">
                    <ShieldCheck className="w-3 h-3" />
                    {profile?.verificationStatus ?? "Citizen Account"}
                  </span>
                  {profile?.accountStatus && (
                    <span className="px-2 py-0.5 rounded-full bg-[#F7ECDF] text-[#A63D12] border border-[#E8D7C3] text-[11px] font-semibold">
                      {profile.accountStatus}
                    </span>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-[#6B615A]">
                  Citizen Profile &amp; Personal Grievance Dashboard • Nanded District
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
              <Link
                href="/citizen?tab=submit"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold transition-colors text-center"
              >
                <FilePlus2 className="w-4 h-4 shrink-0" />
                <span>Submit New Complaint</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setEditingProfile((v) => !v);
                  setProfileMsg(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[10px] border border-[#E5D6C6] bg-[#FBF4EC] hover:border-[#C24A18] text-[#2B2420] text-xs font-semibold transition-colors cursor-pointer"
              >
                <Edit3 className="w-3.5 h-3.5 text-[#C24A18]" />
                <span>{editingProfile ? "Cancel Edit" : "Edit Profile"}</span>
              </button>
              <button
                type="button"
                onClick={() => logout("/")}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-[10px] border border-[#E5D6C6] bg-white hover:bg-rose-50 hover:text-rose-700 text-[#4A423B] text-xs font-semibold transition-colors cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Logout</span>
              </button>
            </div>
          </div>

          {profileMsg && (
            <div
              role="status"
              className={`rounded-lg border px-4 py-2.5 text-xs font-semibold flex items-center gap-2 ${
                profileMsg.type === "ok"
                  ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                  : "bg-rose-50 border-rose-200 text-rose-900"
              }`}
            >
              {profileMsg.type === "ok" ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{profileMsg.text}</span>
            </div>
          )}

          {loadError ? (
            <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-3 text-xs text-rose-900">
              {loadError}
            </div>
          ) : loading && !profile ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 animate-pulse">
              {[1, 2, 3, 4].map((k) => (
                <div key={k} className="h-16 rounded-xl bg-[#F7ECDF]/70" />
              ))}
            </div>
          ) : (
            profile && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                  <div className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] p-3.5 flex items-start gap-3">
                    <Mail className="w-4 h-4 text-[#C24A18] mt-0.5 shrink-0" />
                    <div className="min-w-0">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B615A]">
                        Email Address
                      </div>
                      <div className="text-xs sm:text-sm font-semibold text-[#15110E] break-all mt-0.5">
                        {profile.email}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] p-3.5 flex items-start gap-3">
                    <Phone className="w-4 h-4 text-[#C24A18] mt-0.5 shrink-0" />
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B615A]">
                        Mobile Number
                      </div>
                      <div className="text-xs sm:text-sm font-semibold text-[#15110E] mt-0.5">
                        {profile.mobile || "Not provided (add via Edit Profile)"}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] p-3.5 flex items-start gap-3">
                    <MapPin className="w-4 h-4 text-[#C24A18] mt-0.5 shrink-0" />
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B615A]">
                        Taluka / District
                      </div>
                      <div className="text-xs sm:text-sm font-semibold text-[#15110E] mt-0.5">
                        {profile.taluka}, Nanded District
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] p-3.5 flex items-start gap-3">
                    <User className="w-4 h-4 text-[#173B5E] mt-0.5 shrink-0" />
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B615A]">
                        Citizen User ID
                      </div>
                      <div className="font-mono text-xs sm:text-sm font-bold text-[#173B5E] mt-0.5">
                        {profile.userId}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] p-3.5 flex items-start gap-3">
                    <Globe className="w-4 h-4 text-[#173B5E] mt-0.5 shrink-0" />
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B615A]">
                        Preferred Language
                      </div>
                      <div className="text-xs sm:text-sm font-semibold text-[#15110E] mt-0.5">
                        {langLabel(profile.preferredLanguage)}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] p-3.5 flex items-start gap-3">
                    <Calendar className="w-4 h-4 text-[#173B5E] mt-0.5 shrink-0" />
                    <div>
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#6B615A]">
                        Member Since / Last Login
                      </div>
                      <div className="text-xs font-semibold text-[#15110E] mt-0.5">
                        Joined {profile.createdAt.slice(0, 10)}
                        {profile.lastLoginAt
                          ? ` • Last login ${profile.lastLoginAt.slice(0, 10)}`
                          : ""}
                      </div>
                    </div>
                  </div>
                </div>

                {editingProfile && (
                  <form
                    onSubmit={handleSaveProfile}
                    className="rounded-xl bg-[#FDF8F3] border border-[#E8D7C3] p-4 sm:p-5 space-y-4"
                  >
                    <div className="flex items-center justify-between">
                      <h2 className="text-sm font-bold text-[#15110E]">
                        Update Citizen Profile Details
                      </h2>
                      <button
                        type="button"
                        onClick={() => setEditingProfile(false)}
                        className="p-1 text-[#6B615A] hover:text-[#15110E] cursor-pointer"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4A423B] mb-1">
                          Full Name
                        </label>
                        <input
                          type="text"
                          required
                          value={editName}
                          onChange={(e) => setEditName(e.target.value)}
                          className="w-full h-9 px-3 rounded-lg border border-[#E9DDD0] bg-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4A423B] mb-1">
                          Mobile Number (10 digits)
                        </label>
                        <input
                          type="tel"
                          value={editMobile}
                          onChange={(e) => setEditMobile(e.target.value)}
                          placeholder="10-digit mobile"
                          className="w-full h-9 px-3 rounded-lg border border-[#E9DDD0] bg-white text-xs"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4A423B] mb-1">
                          Taluka
                        </label>
                        <select
                          value={editTaluka}
                          onChange={(e) => setEditTaluka(e.target.value)}
                          className="w-full h-9 px-3 rounded-lg border border-[#E9DDD0] bg-white text-xs"
                        >
                          {talukas.map((tk) => (
                            <option key={tk} value={tk}>
                              {tk}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-[#4A423B] mb-1">
                          Preferred Language
                        </label>
                        <select
                          value={editLang}
                          onChange={(e) => setEditLang(e.target.value as LangCode)}
                          className="w-full h-9 px-3 rounded-lg border border-[#E9DDD0] bg-white text-xs"
                        >
                          <option value="en">English</option>
                          <option value="hi">हिंदी (Hindi)</option>
                          <option value="mr">मराठी (Marathi)</option>
                        </select>
                      </div>
                    </div>
                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={savingProfile}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#2F6B4F] hover:bg-[#24553E] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                      >
                        {savingProfile ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        <span>Save Profile Changes</span>
                      </button>
                    </div>
                  </form>
                )}
              </>
            )
          )}
        </section>

        {/* Dashboard Summary Counters */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
          <button
            type="button"
            onClick={() => {
              setStatusFilter("ALL");
              scrollElementIntoMobileView(complaintsListRef.current);
            }}
            className="text-left rounded-xl bg-[#FFFDFB] border border-[#E9DDD0] hover:border-[#173B5E] p-3.5 sm:p-4 shadow-2xs transition-colors cursor-pointer min-h-[44px]"
          >
            <div className="flex items-center justify-between text-xs text-[#6B615A] font-medium">
              <span>Total Submitted</span>
              <Inbox className="w-4 h-4 text-[#173B5E] shrink-0" />
            </div>
            <div className="text-2xl font-bold text-[#15110E] mt-1 tabular-nums">
              {metrics.total}
            </div>
          </button>
          <button
            type="button"
            onClick={() => {
              setStatusFilter("ACTIVE_GROUP");
              scrollElementIntoMobileView(complaintsListRef.current);
            }}
            className="text-left rounded-xl bg-[#FFFDFB] border border-[#E9DDD0] hover:border-[#C24A18] p-3.5 sm:p-4 shadow-2xs transition-colors cursor-pointer min-h-[44px]"
          >
            <div className="flex items-center justify-between text-xs text-[#6B615A] font-medium">
              <span>Active / In Progress</span>
              <Clock className="w-4 h-4 text-[#C24A18] shrink-0" />
            </div>
            <div className="text-2xl font-bold text-[#C24A18] mt-1 tabular-nums">
              {metrics.active}
            </div>
          </button>
          <button
            type="button"
            onClick={() => {
              setStatusFilter("RESOLVED_GROUP");
              scrollElementIntoMobileView(complaintsListRef.current);
            }}
            className="text-left rounded-xl bg-[#FFFDFB] border border-[#E9DDD0] hover:border-[#2F6B4F] p-3.5 sm:p-4 shadow-2xs transition-colors cursor-pointer min-h-[44px]"
          >
            <div className="flex items-center justify-between text-xs text-[#6B615A] font-medium">
              <span>Resolved / Closed</span>
              <CheckCircle2 className="w-4 h-4 text-[#2F6B4F] shrink-0" />
            </div>
            <div className="text-2xl font-bold text-[#2F6B4F] mt-1 tabular-nums">
              {metrics.resolved}
            </div>
          </button>
          <button
            type="button"
            onClick={() => {
              setStatusFilter("ACTION_NEEDED");
              scrollElementIntoMobileView(complaintsListRef.current);
            }}
            className="text-left rounded-xl bg-[#FFFDFB] border border-[#E9DDD0] hover:border-amber-600 p-3.5 sm:p-4 shadow-2xs transition-colors cursor-pointer min-h-[44px]"
          >
            <div className="flex items-center justify-between text-xs text-[#6B615A] font-medium">
              <span>Action Needed</span>
              <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            </div>
            <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">
              {metrics.actionNeeded}
            </div>
          </button>
        </section>

        {/* Own-Complaint Quick Tracker */}
        <section className="rounded-[16px] bg-[#FFFDFB] border border-[#E9DDD0] p-5 shadow-2xs space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="font-serif text-lg font-bold text-[#15110E]">
                Track My Complaint
              </h2>
              <p className="text-xs text-[#6B615A]">
                Enter a Grievance ID from your submitted complaints to view its live timeline and latest officer updates.
              </p>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (trackIdInput.trim()) lookupOwnComplaint(trackIdInput);
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#6B615A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={trackIdInput}
                onChange={(e) => setTrackIdInput(e.target.value)}
                placeholder="Enter your Grievance ID (e.g., GRV-00801)..."
                className="w-full h-10 pl-10 pr-3 rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] focus:bg-white focus:border-[#C24A18] focus:outline-none text-xs sm:text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={tracking || !trackIdInput.trim()}
              className="h-10 px-5 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer shrink-0"
            >
              {tracking ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              <span>Track My Case</span>
            </button>
          </form>

          {trackError && (
            <div
              role="alert"
              className="rounded-lg bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs text-rose-900 flex items-center gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-rose-700" />
              <span>{trackError}</span>
            </div>
          )}
        </section>

        {/* Tracked Complaint Interactive Detail */}
        <div ref={detailRef} className="scroll-mt-20 md:scroll-mt-0">
          {tracking ? (
            <ComplaintDetailSkeleton />
          ) : (
            trackedCase && (
              <ComplaintDetailDashboard
                t={t}
                trackedCase={trackedCase}
                departments={departments}
                infoResponseText={infoResponseText}
                onChangeInfoResponse={(reqId, text) =>
                  setInfoResponseText((prev) => ({ ...prev, [reqId]: text }))
                }
                onRespondInfo={handleRespondInfo}
                disputeReason={disputeReason}
                onChangeDisputeReason={setDisputeReason}
                disputeMsg={disputeMsg}
                onDisputeOrReopen={handleDisputeOrReopen}
                onSelectRelatedCase={lookupOwnComplaint}
                onNotify={notify}
              />
            )
          )}
        </div>

        {/* My Submitted Complaints & Latest Updates */}
        <section ref={complaintsListRef} className="scroll-mt-20 md:scroll-mt-0 rounded-[20px] bg-[#FFFDFB] border border-[#E9DDD0] p-4 sm:p-6 shadow-2xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="font-serif text-lg sm:text-xl font-bold text-[#15110E]">
                My Submitted Complaints &amp; Latest Updates ({complaints.length})
              </h2>
              <p className="text-xs text-[#6B615A] mt-0.5">
                All complaints linked to your account with live status, submission date, and latest officer/AI update.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2 w-full sm:w-auto">
              <div className="relative w-full sm:w-auto">
                <Search className="w-3.5 h-3.5 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search ID, category..."
                  className="w-full sm:w-auto h-11 sm:h-9 pl-8 pr-3 rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] text-xs focus:bg-white focus:border-[#C24A18] focus:outline-none"
                />
              </div>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter complaints by status"
                className="w-full sm:w-auto h-11 sm:h-9 px-3 rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] text-xs text-[#15110E] focus:outline-none"
              >
                <option value="ALL">All Statuses</option>
                <option value="ACTIVE_GROUP">Active / In Progress</option>
                <option value="RESOLVED_GROUP">Resolved / Closed</option>
                <option value="ACTION_NEEDED">Action Needed</option>
                {statusOptions.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {loading ? (
            <div className="py-10 text-center text-xs text-[#6B615A]">
              Loading your submitted complaints...
            </div>
          ) : filteredComplaints.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[#E8D7C3] bg-[#FDF8F3] py-12 px-4 text-center space-y-3">
              <Inbox className="w-8 h-8 text-[#C24A18] mx-auto" />
              <div className="text-sm font-bold text-[#15110E]">
                {complaints.length === 0
                  ? "No complaints submitted from your account yet"
                  : "No complaints match your filter"}
              </div>
              <p className="text-xs text-[#6B615A] max-w-md mx-auto">
                {complaints.length === 0
                  ? "Submit your first civic complaint and track every step of its resolution right here."
                  : "Try clearing the search box or switching status filter."}
              </p>
              {complaints.length === 0 && (
                <Link
                  href="/citizen?tab=submit"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C24A18] text-white text-xs font-semibold"
                >
                  <FilePlus2 className="w-3.5 h-3.5" />
                  <span>Submit Your First Complaint</span>
                </Link>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredComplaints.map((c) => {
                const isSelected = trackedCase?.grievance.grievance_id === c.grievance_id;
                return (
                  <article
                    key={c.grievance_id}
                    className={`rounded-xl border p-4 transition-all space-y-3 ${
                      isSelected
                        ? "border-[#C24A18] bg-[#FCEEE5]/35"
                        : "border-[#E9DDD0] bg-[#FDF8F3]/60 hover:border-[#C24A18]/60"
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="space-y-1 min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-[#FCEEE5] text-[#C24A18] border border-[#E8D7C3]">
                            {c.grievance_id}
                          </span>
                          <StatusBadge status={c.status} />
                          <PriorityBadge priority={c.priority} />
                          {c.open_info_requests > 0 && (
                            <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 border border-amber-200 text-[10px] font-bold">
                              Info Requested ({c.open_info_requests})
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-[#15110E] pt-0.5">
                          {c.subcategory}{" "}
                          <span className="font-normal text-xs text-[#6B615A]">
                            ({c.category})
                          </span>
                        </h3>
                        <p className="text-xs text-[#4A423B] line-clamp-2">{c.complaint_text}</p>
                      </div>

                      <button
                        type="button"
                        onClick={() => lookupOwnComplaint(c.grievance_id)}
                        className="w-full sm:w-auto shrink-0 inline-flex items-center justify-center gap-1.5 px-3.5 py-2.5 sm:py-2 min-h-[44px] sm:min-h-0 rounded-lg bg-[#173B5E] hover:bg-[#142B40] text-white text-xs font-semibold transition-colors cursor-pointer"
                      >
                        <span>{isSelected ? "Viewing Timeline" : "Track & View Details"}</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-[#6B615A]">
                      <span className="inline-flex items-center gap-1">
                        <Building2 className="w-3.5 h-3.5 text-[#173B5E]" />
                        <span>{c.department_name}</span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-[#C24A18]" />
                        <span>
                          {c.broad_location_locality}, {c.broad_location_taluka}
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Submitted: {c.submission_date}</span>
                      </span>
                    </div>

                    {(c.latestUpdate || c.resolution_text) && (
                      <div className="rounded-lg bg-[#FFFDFB] border border-[#E9DDD0] px-3.5 py-2.5 text-xs space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#173B5E]">
                          <span className="inline-flex items-center gap-1.5">
                            <MessageSquareText className="w-3.5 h-3.5 text-[#C24A18]" />
                            <span>
                              Latest Update
                              {c.latestUpdate
                                ? ` • ${c.latestUpdate.actorName} (${c.latestUpdate.action})`
                                : ""}
                            </span>
                          </span>
                          {c.latestUpdate?.createdAt && (
                            <span className="text-[#6B615A] font-normal">
                              {c.latestUpdate.createdAt.slice(0, 10)}
                            </span>
                          )}
                        </div>
                        <p className="text-[#4A423B] leading-relaxed">
                          {c.resolution_text || c.latestUpdate?.explanation}
                        </p>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <LandingFooter />
    </div>
  );
}
