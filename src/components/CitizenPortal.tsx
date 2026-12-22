"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Building2, CheckCircle2, Info, Lock, LogIn, UserPlus, X } from "lucide-react";
import { LandingFooter } from "@/components/landing/LandingFooter";
import { LandingNavbar } from "@/components/landing/LandingNavbar";
import { CitizenHero } from "@/components/citizen/CitizenHero";
import {
  ComplaintDetailDashboard,
  ComplaintDetailSkeleton,
  type TrackedCaseData,
} from "@/components/citizen/ComplaintDetailDashboard";
import { HelpSupportSection } from "@/components/citizen/HelpSupportSection";
import { CitizenGuideSection } from "@/components/citizen/CitizenGuideSection";
import { MySubmittedCasesDashboard } from "@/components/citizen/MySubmittedCasesDashboard";
import { ReviewConfirmCard } from "@/components/citizen/ReviewConfirmCard";
import { SafetyPrivacyCard } from "@/components/citizen/SafetyPrivacyCard";
import { SmartAiAssistanceCard } from "@/components/citizen/SmartAiAssistanceCard";
import { SubmissionReceiptCard } from "@/components/citizen/SubmissionReceiptCard";
import { SubmitComplaintForm } from "@/components/citizen/SubmitComplaintForm";
import { TrackSearchPanel } from "@/components/citizen/TrackSearchPanel";
import { UI_COPY } from "@/lib/i18n";
import { usePortalLang } from "@/lib/use-portal-lang";
import { usePortalSession } from "@/lib/use-portal-session";
import type {
  CategoryRecord,
  DepartmentRecord,
  GrievanceRecord,
  SessionContext,
  TriagePreviewResult,
} from "@/lib/types";

interface SpeechRecognitionEventLike {
  results: ArrayLike<ArrayLike<{ transcript: string }>>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

const RECENT_STORAGE_KEY = "samadhansetu_recent_tracks";

export function CitizenPortal({
  initialDepartments = [],
  initialCategories = [],
  initialTalukas = [],
  initialSession = null,
}: {
  initialDepartments?: DepartmentRecord[];
  initialCategories?: CategoryRecord[];
  initialTalukas?: string[];
  initialSession?: SessionContext | null;
} = {}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const idParam = searchParams.get("id");
  const deptParam = searchParams.get("dept")?.toUpperCase() ?? "";
  const categoryParam = searchParams.get("category")?.toUpperCase() ?? "";
  const { session } = usePortalSession(initialSession);
  const isAuthenticated = Boolean(session.isAuthenticated && session.userId);
  const isCitizenAuthenticated = isAuthenticated && session.role === "CITIZEN";

  const initialTab =
    tabParam === "track" && isAuthenticated
      ? "track"
      : tabParam === "help"
        ? "help"
        : tabParam === "guide"
          ? "guide"
          : "submit";

  const [lang, setLang] = usePortalLang();
  const [activeTab, setActiveTab] = useState<"submit" | "track" | "help" | "guide">(initialTab);
  const [talukas, setTalukas] = useState<string[]>(initialTalukas);
  const [categories, setCategories] = useState<CategoryRecord[]>(initialCategories);
  const [departments, setDepartments] = useState<DepartmentRecord[]>(initialDepartments);

  // Form state
  const [complaintText, setComplaintText] = useState("");
  const [taluka, setTaluka] = useState("");
  const [locality, setLocality] = useState("");
  const [citizenName, setCitizenName] = useState("");
  const [citizenContact, setCitizenContact] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [overrideCategoryId, setOverrideCategoryId] = useState(categoryParam);
  const [preselectedDept, setPreselectedDept] = useState(deptParam);

  // Voice input state
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(true);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Live AI preview
  const [livePreview, setLivePreview] = useState<TriagePreviewResult | null>(null);
  const [analyzingLive, setAnalyzingLive] = useState(false);

  // Review & Confirm state
  const [preview, setPreview] = useState<TriagePreviewResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const analyzingRef = useRef(false);
  const submittingRef = useRef(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    grievanceId: string;
    status: string;
    incidentId: string | null;
    traceId?: string | null;
  } | null>(null);

  // Track state
  const [trackId, setTrackId] = useState("");
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackedCase, setTrackedCase] = useState<TrackedCaseData | null>(null);
  const [recentIds, setRecentIds] = useState<string[]>([]);
  const [infoResponseText, setInfoResponseText] = useState<Record<string, string>>({});
  const [disputeReason, setDisputeReason] = useState("");
  const [disputeMsg, setDisputeMsg] = useState<string | null>(null);
  const [myHistory, setMyHistory] = useState<{
    items: GrievanceRecord[];
    total: number;
    page: number;
    totalPages: number;
  } | null>(null);
  const [loadingHistory, setLoadingHistory] = useState(false);

  const [toast, setToast] = useState<{
    type: "success" | "info" | "error";
    message: string;
  } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const trackedResultRef = useRef<HTMLDivElement | null>(null);

  const t = UI_COPY[lang];

  function notify(type: "success" | "info" | "error", message: string) {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ type, message });
    toastTimerRef.current = setTimeout(() => {
      setToast(null);
    }, 4500);
  }

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (tabParam === "track" && isAuthenticated) {
      setActiveTab("track");
    } else if (tabParam === "help" || tabParam === "guide" || tabParam === "submit") {
      setActiveTab(tabParam);
    }
    if (deptParam) {
      setPreselectedDept(deptParam);
    }
    if (categoryParam) {
      setOverrideCategoryId(categoryParam);
    }
    if (idParam && isAuthenticated) {
      setActiveTab("track");
      lookupCase(idParam);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabParam, idParam, deptParam, categoryParam, isAuthenticated]);

  useEffect(() => {
    if (!isCitizenAuthenticated) return;
    fetch("/api/citizen/profile", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data?.profile) return;
        setCitizenName((prev) => prev || data.profile.fullName || "");
        setCitizenContact((prev) => prev || data.profile.mobile || data.profile.email || "");
      })
      .catch(() => {});
  }, [isCitizenAuthenticated]);

  async function loadMyHistory(targetPage = 1) {
    if (!isAuthenticated) {
      setMyHistory({ items: [], total: 0, page: 1, totalPages: 1 });
      return;
    }
    setLoadingHistory(true);
    try {
      const res = await fetch(`/api/grievances/my?page=${targetPage}&pageSize=50`);
      if (res.ok) {
        setMyHistory(await res.json());
      }
    } finally {
      setLoadingHistory(false);
    }
  }

  useEffect(() => {
    if (
      initialTalukas.length === 0 ||
      initialCategories.length === 0 ||
      initialDepartments.length === 0
    ) {
      fetch("/api/meta")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!data) return;
          setTalukas(data.talukas ?? []);
          setCategories(data.categories ?? []);
          setDepartments(data.departments ?? []);
        })
        .catch(() => {});
    }

    loadMyHistory(1);

    try {
      const saved = window.localStorage.getItem(RECENT_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          setRecentIds(parsed.filter((x): x is string => typeof x === "string").slice(0, 5));
        }
      }
    } catch {
      // Ignore storage restrictions
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    if (!w.SpeechRecognition && !w.webkitSpeechRecognition) {
      setVoiceSupported(false);
    }
  }, []);

  useEffect(() => {
    loadMyHistory(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, isAuthenticated]);

  useEffect(() => {
    if (activeTab !== "submit" || preview || submittedReceipt) return;
    if (complaintText.trim().length < 12) {
      setLivePreview(null);
      setAnalyzingLive(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setAnalyzingLive(true);
      try {
        const res = await fetch("/api/triage/preview", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            complaintText,
            language: lang,
            taluka,
            locality,
            overrideCategoryId: overrideCategoryId || undefined,
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as TriagePreviewResult;
          setLivePreview(data);
        }
      } catch {
        // Ignore aborted background requests
      } finally {
        if (!controller.signal.aborted) {
          setAnalyzingLive(false);
        }
      }
    }, 450);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [complaintText, lang, taluka, locality, overrideCategoryId, activeTab, preview, submittedReceipt]);

  const citizenStats = useMemo(() => {
    const items = myHistory?.items ?? [];
    const total = myHistory?.total ?? items.length;
    const resolved = items.filter((g) => ["Resolved", "Closed"].includes(g.status)).length;
    const pending = Math.max(0, items.length - resolved);
    return { total, pending, resolved };
  }, [myHistory]);

  function saveRecentSearch(cleanId: string) {
    setRecentIds((prev) => {
      const next = [cleanId, ...prev.filter((id) => id !== cleanId)].slice(0, 5);
      try {
        window.localStorage.setItem(RECENT_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  }

  function clearRecentSearches() {
    setRecentIds([]);
    try {
      window.localStorage.removeItem(RECENT_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
  }

  function toggleVoice() {
    if (listening && recognitionRef.current) {
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceSupported(false);
      return;
    }

    const rec = new SpeechRec();
    rec.lang = lang === "hi" ? "hi-IN" : lang === "mr" ? "mr-IN" : "en-IN";
    rec.interimResults = false;
    rec.continuous = false;
    rec.onresult = (ev) => {
      setVoiceNotice(null);
      const transcript = ev.results?.[0]?.[0]?.transcript ?? "";
      if (transcript) {
        setComplaintText((prev) => (prev ? `${prev} ${transcript}` : transcript));
      }
    };
    rec.onerror = () => {
      setListening(false);
      setVoiceNotice(t.voiceError);
    };
    rec.onend = () => setListening(false);

    recognitionRef.current = rec;
    setVoiceNotice(null);
    setListening(true);
    try {
      rec.start();
    } catch {
      setListening(false);
      setVoiceNotice(t.voiceError);
    }
  }

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    if (analyzingRef.current || analyzing) return;
    setSubmitError(null);
    if (complaintText.trim().length < 5) {
      setSubmitError("Please enter at least 5 characters describing your grievance.");
      return;
    }
    analyzingRef.current = true;
    setAnalyzing(true);
    try {
      const res = await fetch("/api/triage/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          complaintText,
          language: lang,
          taluka,
          locality,
          overrideCategoryId: overrideCategoryId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error ?? "Unable to analyze complaint.");
      } else {
        setPreview(data);
        setLivePreview(data);
        if (!taluka && data.taluka) setTaluka(data.taluka);
        if (!locality && data.locality) setLocality(data.locality);
      }
    } catch {
      setSubmitError("Network error while analyzing complaint.");
    } finally {
      analyzingRef.current = false;
      setAnalyzing(false);
    }
  }

  async function handleOverrideCategory(nextCat: string) {
    setOverrideCategoryId(nextCat);
    try {
      const res = await fetch("/api/triage/preview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          complaintText,
          language: lang,
          taluka,
          locality,
          overrideCategoryId: nextCat,
        }),
      });
      if (res.ok) {
        const updated = (await res.json()) as TriagePreviewResult;
        setPreview(updated);
        setLivePreview(updated);
      } else {
        notify("error", "Unable to recalculate department routing.");
      }
    } catch {
      notify("error", "Network error while recalculating department routing.");
    }
  }

  async function handleConfirmSubmit() {
    if (submittingRef.current || submitting) return;
    setSubmitError(null);
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const form = new FormData();
      form.append("complaintText", complaintText);
      form.append("language", lang);
      form.append("taluka", taluka);
      form.append("locality", locality);
      if (overrideCategoryId || preview?.category.category_id) {
        form.append("categoryId", overrideCategoryId || preview!.category.category_id);
      }
      if (citizenName) form.append("citizenName", citizenName);
      if (citizenContact) form.append("citizenContact", citizenContact);
      form.append("confirmed", "true");
      for (const f of files) {
        form.append("attachments", f);
      }

      const res = await fetch("/api/grievances", {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) {
        setSubmitError(data.error ?? "Failed to submit grievance.");
      } else {
        setSubmittedReceipt({
          grievanceId: data.grievanceId,
          status: data.status,
          incidentId: data.incidentId,
          traceId: data.traceId ?? null,
        });
        notify("success", `Complaint ${data.grievanceId} registered (${data.status}).`);
        setPreview(null);
        setLivePreview(null);
        setComplaintText("");
        setTaluka("");
        setLocality("");
        setCitizenName("");
        setCitizenContact("");
        setFiles([]);
        setOverrideCategoryId("");
        loadMyHistory(1);
      }
    } catch {
      setSubmitError("Network error while submitting grievance.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function lookupCase(idToLookup: string) {
    let cleanId = idToLookup.trim().toUpperCase().replace(/\s+/g, "-");
    if (/^\d+$/.test(cleanId)) {
      cleanId = `GRV-${cleanId.padStart(5, "0")}`;
    } else if (/^GRV\d+$/.test(cleanId)) {
      cleanId = `GRV-${cleanId.slice(3).padStart(5, "0")}`;
    }
    if (!cleanId) return;
    setTrackId(cleanId);
    setTrackError(null);
    setDisputeMsg(null);
    setTracking(true);
    try {
      const res = await fetch(`/api/grievances/${encodeURIComponent(cleanId)}`);
      const data = await res.json();
      if (!res.ok) {
        setTrackedCase(null);
        const errMsg = data.error ?? "Grievance not found.";
        setTrackError(errMsg);
        notify("error", `${cleanId}: ${errMsg}`);
      } else {
        setTrackedCase(data);
        saveRecentSearch(cleanId);
        notify(
          data.grievance.status === "Resolved" || data.grievance.status === "Closed"
            ? "success"
            : "info",
          `${data.grievance.grievance_id} loaded — Status: ${data.grievance.status}`
        );
        setTimeout(() => {
          trackedResultRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
        }, 80);
      }
    } catch {
      setTrackError("Network error while fetching case.");
      notify("error", "Network error while fetching case details.");
    } finally {
      setTracking(false);
    }
  }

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
      await lookupCase(trackedCase.grievance.grievance_id);
    } else {
      notify("error", "Unable to send your response. Please try again.");
    }
  }

  async function handleCitizenDisputeOrReopen(action: "CITIZEN_DISPUTE" | "CITIZEN_REOPEN") {
    if (!trackedCase || !disputeReason.trim()) return;
    setDisputeMsg(null);
    const res = await fetch(
      `/api/grievances/${encodeURIComponent(trackedCase.grievance.grievance_id)}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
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
      await lookupCase(trackedCase.grievance.grievance_id);
    } else {
      const errMsg = data.error ?? "Unable to submit request.";
      setDisputeMsg(errMsg);
      notify("error", errMsg);
    }
  }

  const submitStage: 1 | 2 | 3 = submittedReceipt ? 3 : preview ? 2 : 1;

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-[#FDF8F3] to-[#FAEFE4] text-[#15110E] font-sans antialiased">
      <LandingNavbar
        activePath={activeTab === "guide" ? "submit" : activeTab}
        lang={lang}
        onChangeLang={setLang}
        initialSession={session}
      />

      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 max-w-sm w-[calc(100%-2.5rem)] sm:w-auto no-print animate-fade-slide-up"
        >
          <div
            className={`rounded-lg border px-4 py-3 shadow-lg flex items-center gap-3 text-xs sm:text-sm font-semibold ${
              toast.type === "success"
                ? "bg-[#142B49] text-white border-slate-700"
                : toast.type === "error"
                  ? "bg-rose-700 text-white border-rose-600"
                  : "bg-white text-[#172B4D] border-[#E2E8F0]"
            }`}
          >
            {toast.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-[#0D9488] shrink-0" aria-hidden="true" />
            ) : toast.type === "error" ? (
              <AlertCircle className="w-4 h-4 text-rose-100 shrink-0" aria-hidden="true" />
            ) : (
              <Info className="w-4 h-4 text-[#2563EB] shrink-0" aria-hidden="true" />
            )}
            <span className="flex-1">{toast.message}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              aria-label="Dismiss notification"
              className="p-1 rounded-lg opacity-75 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      )}

      {activeTab !== "help" && (
        <CitizenHero
          t={t}
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          submitStage={submitStage}
          isAuthenticated={isAuthenticated}
          actorName={session.actorName}
          citizenStats={citizenStats}
        />
      )}

      <main className="max-w-7xl w-full mx-auto px-4 sm:px-6 pb-14 flex-1">
        {activeTab === "help" ? (
          <HelpSupportSection
            t={t}
            lang={lang}
            isAuthenticated={isAuthenticated}
            categories={categories}
            onSwitchToTrack={() =>
              isAuthenticated ? setActiveTab("track") : router.push("/login")
            }
            onSwitchToSubmit={() => setActiveTab("submit")}
          />
        ) : activeTab === "guide" ? (
          <CitizenGuideSection
            lang={lang}
            isAuthenticated={isAuthenticated}
            onSwitchToSubmit={() => setActiveTab("submit")}
            onSwitchToTrack={() =>
              isAuthenticated ? setActiveTab("track") : router.push("/login")
            }
          />
        ) : !isAuthenticated ? (
          <section className="max-w-lg mx-auto rounded-[20px] border border-[#E9DDD0] bg-[#FFFDFB] p-6 sm:p-8 text-center space-y-4 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-[#FCEEE5] border border-[#E8D7C3] text-[#C24A18] flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>
            <h2 className="font-serif text-xl font-bold text-[#15110E]">
              {activeTab === "track"
                ? "Sign In to Track Your Complaints"
                : "Sign In Required to Submit a Complaint"}
            </h2>
            <p className="text-xs sm:text-sm text-[#6B615A] leading-relaxed">
              {activeTab === "track"
                ? "For citizen privacy, you can track only complaints submitted from your own verified citizen account."
                : "Please sign in or create a citizen account first so your complaint is linked to your Citizen Profile and you can track live updates."}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Link
                href={
                  activeTab === "track"
                    ? "/login?next=%2Fcitizen%3Ftab%3Dtrack"
                    : "/login?next=%2Fcitizen%3Ftab%3Dsubmit"
                }
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold"
              >
                <LogIn className="w-4 h-4" />
                <span>Login to Continue →</span>
              </Link>
              <Link
                href={
                  activeTab === "track"
                    ? "/signup?next=%2Fcitizen%3Ftab%3Dtrack"
                    : "/signup?next=%2Fcitizen%3Ftab%3Dsubmit"
                }
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-[10px] border border-[#E5D6C6] bg-[#FBF4EC] hover:border-[#C24A18] text-[#15110E] text-xs sm:text-sm font-semibold"
              >
                <UserPlus className="w-4 h-4 text-[#C24A18]" />
                <span>Create Citizen Account</span>
              </Link>
            </div>
          </section>
        ) : activeTab === "submit" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8">
              {submittedReceipt ? (
                <SubmissionReceiptCard
                  t={t}
                  receipt={submittedReceipt}
                  onTrackCase={(id) => {
                    setSubmittedReceipt(null);
                    if (isAuthenticated) {
                      setActiveTab("track");
                      lookupCase(id);
                    } else {
                      router.push("/login");
                    }
                  }}
                  onSubmitAnother={() => setSubmittedReceipt(null)}
                />
              ) : !preview ? (
                <div className="space-y-4">
                  {(preselectedDept || overrideCategoryId) && (
                    <div className="rounded-xl bg-blue-50 border border-blue-200 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#142B4A]">
                      <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 shrink-0 text-[#2563EB]" />
                        <span>
                          Pre-selected context:{" "}
                          {preselectedDept && <strong className="font-mono">{preselectedDept}</strong>}
                          {(() => {
                            const matchedCat = categories.find(
                              (c) => c.category_id === overrideCategoryId
                            );
                            if (matchedCat) {
                              return ` • ${matchedCat.category_id} (${matchedCat.subcategory}, ${matchedCat.sla_days}d SLA)`;
                            }
                            return overrideCategoryId ? ` • ${overrideCategoryId}` : "";
                          })()}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setPreselectedDept("");
                          setOverrideCategoryId("");
                        }}
                        className="font-semibold underline hover:text-[#2563EB]"
                      >
                        Clear
                      </button>
                    </div>
                  )}

                  <SubmitComplaintForm
                    t={t}
                    lang={lang}
                    onChangeLang={setLang}
                    talukas={talukas}
                    categories={categories}
                    overrideCategoryId={overrideCategoryId}
                    onChangeOverrideCategoryId={setOverrideCategoryId}
                    complaintText={complaintText}
                    onChangeComplaintText={setComplaintText}
                    taluka={taluka}
                    onChangeTaluka={setTaluka}
                    locality={locality}
                    onChangeLocality={setLocality}
                    citizenName={citizenName}
                    onChangeCitizenName={setCitizenName}
                    citizenContact={citizenContact}
                    onChangeCitizenContact={setCitizenContact}
                    files={files}
                    onChangeFiles={setFiles}
                    listening={listening}
                    voiceSupported={voiceSupported}
                    voiceNotice={voiceNotice}
                    onToggleVoice={toggleVoice}
                    livePreview={livePreview}
                    analyzingLive={analyzingLive}
                    analyzing={analyzing}
                    submitError={submitError}
                    onSubmitAnalyze={handleAnalyze}
                  />
                </div>
              ) : (
                <ReviewConfirmCard
                  t={t}
                  preview={preview}
                  categories={categories}
                  overrideCategoryId={overrideCategoryId}
                  complaintText={complaintText}
                  citizenName={citizenName}
                  citizenContact={citizenContact}
                  filesCount={files.length}
                  submitting={submitting}
                  submitError={submitError}
                  onOverrideCategory={handleOverrideCategory}
                  onConfirmSubmit={handleConfirmSubmit}
                  onBackEdit={() => setPreview(null)}
                />
              )}
            </div>

            <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-20">
              <SmartAiAssistanceCard
                t={t}
                livePreview={preview ?? livePreview}
                analyzingLive={analyzingLive}
              />
              <SafetyPrivacyCard t={t} />
            </aside>
          </div>
        ) : !isAuthenticated ? (
          <section className="max-w-lg mx-auto rounded-[20px] border border-[#E9DDD0] bg-[#FFFDFB] p-6 sm:p-8 text-center space-y-4 shadow-2xs">
            <div className="w-12 h-12 rounded-2xl bg-[#FCEEE5] border border-[#E8D7C3] text-[#C24A18] flex items-center justify-center mx-auto">
              <Lock className="w-5 h-5" />
            </div>
            <h2 className="font-serif text-xl font-bold text-[#15110E]">
              Sign In to Track Your Complaints
            </h2>
            <p className="text-xs sm:text-sm text-[#6B615A] leading-relaxed">
              For citizen privacy, you can track only complaints submitted from your own verified citizen account.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold"
              >
                <LogIn className="w-4 h-4" />
                <span>Login</span>
              </Link>
              <Link
                href="/signup"
                className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-[10px] border border-[#E5D6C6] bg-[#FBF4EC] hover:border-[#C24A18] text-[#15110E] text-xs sm:text-sm font-semibold"
              >
                <UserPlus className="w-4 h-4 text-[#C24A18]" />
                <span>Create Citizen Account</span>
              </Link>
            </div>
          </section>
        ) : (
          <div className="space-y-6">
            <TrackSearchPanel
              t={t}
              trackId={trackId}
              onChangeTrackId={setTrackId}
              tracking={tracking}
              trackError={trackError}
              recentIds={recentIds}
              onClearRecent={clearRecentSearches}
              myCases={myHistory?.items ?? []}
              onLookup={lookupCase}
            />

            <div ref={trackedResultRef}>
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
                    onDisputeOrReopen={handleCitizenDisputeOrReopen}
                    onSelectRelatedCase={lookupCase}
                    onNotify={notify}
                  />
                )
              )}
            </div>

            <MySubmittedCasesDashboard
              t={t}
              myHistory={myHistory}
              loading={loadingHistory}
              selectedId={trackedCase?.grievance.grievance_id ?? ""}
              onSelectCase={(id) => {
                lookupCase(id);
                window.scrollTo({ top: 180, behavior: "smooth" });
              }}
              onPageChange={loadMyHistory}
              onSubmitFirst={() => setActiveTab("submit")}
            />
          </div>
        )}
      </main>

      <LandingFooter />
    </div>
  );
}
