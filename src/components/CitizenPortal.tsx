"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { AlertCircle, Building2, CheckCircle2, FileText, HelpCircle, Info, Lock, LogIn, RefreshCw, Search, ShieldCheck, Trash2, UserPlus, WifiOff, X } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { checkBackendReachable } from "@/lib/offline/connectivity-service";
import {
  createClientSubmissionId,
  discardCitizenDraft,
  filesToOfflineBlobs,
  loadCitizenActiveDraft,
  offlineBlobsToFiles,
  saveCitizenDraft,
} from "@/lib/offline/draft-service";
import {
  enqueueOfflineSubmission,
  listPendingCitizenQueue,
} from "@/lib/offline/offline-queue";
import type { OfflineDraftRecord } from "@/lib/offline/offline-types";
import { syncPendingCitizenQueue } from "@/lib/offline/sync-service";
import { cachedFetchJson, invalidateClientCache } from "@/lib/client-cache";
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
import { WhatHappensNextTimeline } from "@/components/citizen/WhatHappensNextTimeline";
import type { SelectedGisLocation } from "@/components/citizen/NandedLocationPicker";
import { TrackSearchPanel } from "@/components/citizen/TrackSearchPanel";
import { AiImageComplaintPanel } from "@/components/citizen/AiImageComplaintPanel";

const VirtualInterviewerWorkspace = dynamic(
  () =>
    import("@/components/citizen/interviewer/VirtualInterviewerWorkspace").then(
      (m) => m.VirtualInterviewerWorkspace
    ),
  { ssr: false }
);
import { formatLocalizedNumber, toLocalizedDigits, UI_COPY } from "@/lib/i18n";
import { scrollElementIntoMobileView } from "@/lib/use-mobile-scroll";
import { usePortalLang } from "@/lib/use-portal-lang";
import { usePortalSession } from "@/lib/use-portal-session";
import type {
  CategoryRecord,
  DepartmentRecord,
  GrievanceRecord,
  SessionContext,
  TriagePreviewResult,
} from "@/lib/types";
import type { ActivePolicyClientPayload } from "@/components/citizen/SubmitComplaintForm";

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
  const textParam = searchParams.get("text") ?? "";
  const talukaParam = searchParams.get("taluka") ?? "";
  const { session } = usePortalSession(initialSession);
  const isAuthenticated = Boolean(session.isAuthenticated && session.userId);
  const isCitizenAuthenticated = isAuthenticated && session.role === "CITIZEN";

  const initialTab =
    tabParam === "track"
      ? "track"
      : tabParam === "interview"
        ? "interview"
        : tabParam === "help"
          ? "help"
          : tabParam === "guide"
            ? "guide"
            : "submit";

  const [lang, setLang] = usePortalLang();
  const [activeTab, setActiveTab] = useState<"submit" | "interview" | "track" | "help" | "guide">(initialTab);
  const [talukas, setTalukas] = useState<string[]>(initialTalukas);
  const [categories, setCategories] = useState<CategoryRecord[]>(initialCategories);
  const [departments, setDepartments] = useState<DepartmentRecord[]>(initialDepartments);

  // Form state
  const [complaintText, setComplaintText] = useState("");
  const [taluka, setTaluka] = useState("");
  const [locality, setLocality] = useState("");
  const [selectedGisLocation, setSelectedGisLocation] = useState<SelectedGisLocation | null>(null);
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
  const [activePolicy, setActivePolicy] = useState<ActivePolicyClientPayload | null>(null);
  const [startedPolicyVersionId, setStartedPolicyVersionId] = useState<string | null>(null);
  const [policyAnswers, setPolicyAnswers] = useState<Record<string, unknown>>({});
  const [policyConflictNotice, setPolicyConflictNotice] = useState<{
    message: string;
    highlightedFields: string[];
  } | null>(null);
  const [isOffline, setIsOffline] = useState(false);
  const [clientSubmissionId, setClientSubmissionId] = useState<string>(() => createClientSubmissionId());
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [storageWarning, setStorageWarning] = useState<string | null>(null);
  const [pendingQueue, setPendingQueue] = useState<OfflineDraftRecord[]>([]);
  const [syncingQueue, setSyncingQueue] = useState(false);
  const [discardConfirmId, setDiscardConfirmId] = useState<string | null>(null);
  const draftRestoredRef = useRef(false);

  const activeDraftId = session.userId ? `DRAFT_${session.userId}` : null;

  const refreshOfflineQueue = useCallback(async () => {
    if (!session.isAuthenticated || !session.userId) {
      setPendingQueue([]);
      return;
    }
    const items = await listPendingCitizenQueue(session.userId);
    setPendingQueue(items);
  }, [session.isAuthenticated, session.userId]);

  const runQueueSync = useCallback(
    async (forceManual = false) => {
      if (!session.isAuthenticated || !session.userId || syncingQueue) return;
      setSyncingQueue(true);
      try {
        const summary = await syncPendingCitizenQueue(session.userId, { forceManual });
        if (summary.skippedOffline) {
          setIsOffline(true);
        } else {
          setIsOffline(false);
        }
        if (summary.submitted.length > 0) {
          const latest = summary.submitted[summary.submitted.length - 1];
          notify(
            "success",
            `Saved complaint submitted (${latest.grievanceId}${latest.deduplicated ? " • deduplicated" : ""}).`
          );
          loadMyHistory(1);
        }
        await refreshOfflineQueue();
      } finally {
        setSyncingQueue(false);
      }
    },
    [session.isAuthenticated, session.userId, syncingQueue, refreshOfflineQueue]
  );

  // Restore saved draft & pending queue on mount / login
  useEffect(() => {
    if (!session.isAuthenticated || !session.userId) {
      draftRestoredRef.current = false;
      setPendingQueue([]);
      return;
    }
    let cancelled = false;
    (async () => {
      await refreshOfflineQueue();
      if (draftRestoredRef.current) return;
      draftRestoredRef.current = true;
      const saved = await loadCitizenActiveDraft(session.userId!);
      if (cancelled || !saved) return;
      if (
        !complaintText &&
        !taluka &&
        !locality &&
        saved.complaintText
      ) {
        setComplaintText(saved.complaintText);
        setTaluka(saved.taluka || "");
        setLocality(saved.locality || "");
        setSelectedGisLocation(saved.selectedGisLocation ?? null);
        setOverrideCategoryId(saved.categoryId || "");
        setCitizenName(saved.citizenName || "");
        setCitizenContact(saved.citizenContact || "");
        setPolicyAnswers(saved.answersJson ?? {});
        if (saved.policyVersionId) setStartedPolicyVersionId(saved.policyVersionId);
        if (saved.clientSubmissionId) setClientSubmissionId(saved.clientSubmissionId);
        if (saved.evidenceFiles?.length) {
          setFiles(offlineBlobsToFiles(saved.evidenceFiles));
        }
        setDraftSavedAt(saved.updatedAt);
        notify("info", "Restored your locally saved complaint draft.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [session.isAuthenticated, session.userId, refreshOfflineQueue]);

  // Auto-save active draft to IndexedDB (citizen-scoped)
  useEffect(() => {
    if (!session.isAuthenticated || !session.userId || !activeDraftId) return;
    const hasContent =
      Boolean(complaintText.trim()) ||
      Boolean(taluka) ||
      Boolean(locality.trim()) ||
      files.length > 0 ||
      Object.keys(policyAnswers).length > 0;
    if (!hasContent) return;

    const timer = window.setTimeout(() => {
      void (async () => {
        const res = await saveCitizenDraft({
          draftId: activeDraftId,
          citizenUserId: session.userId!,
          clientSubmissionId,
          complaintText,
          language: lang,
          taluka,
          locality,
          selectedGisLocation,
          categoryId: overrideCategoryId || preview?.category.category_id || "",
          citizenName,
          citizenContact,
          policyVersionId: startedPolicyVersionId,
          answersJson: policyAnswers,
          evidenceFiles: filesToOfflineBlobs(files),
          syncState: "DRAFT",
          retryCount: 0,
          nextRetryAt: null,
          lastError: null,
          createdAt: draftSavedAt ?? Date.now(),
          updatedAt: Date.now(),
        });
        if (res.data) setDraftSavedAt(res.data.updatedAt);
        if (!res.ok && res.errorCode === "QUOTA_EXCEEDED") {
          setStorageWarning(res.message ?? "Device storage full; attachments could not be cached.");
        } else {
          setStorageWarning(null);
        }
      })();
    }, 600);

    return () => window.clearTimeout(timer);
  }, [
    session.isAuthenticated,
    session.userId,
    activeDraftId,
    clientSubmissionId,
    complaintText,
    lang,
    taluka,
    locality,
    selectedGisLocation,
    overrideCategoryId,
    preview,
    citizenName,
    citizenContact,
    startedPolicyVersionId,
    policyAnswers,
    files,
    draftSavedAt,
  ]);

  // Connectivity detection + auto-sync on reconnect
  useEffect(() => {
    const syncOnline = async () => {
      const reachable = await checkBackendReachable();
      setIsOffline(!reachable);
      if (reachable && session.isAuthenticated && session.userId) {
        void runQueueSync(false);
      }
    };
    void syncOnline();
    const onOnline = () => void syncOnline();
    const onOffline = () => setIsOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    const interval = window.setInterval(() => {
      if (
        isOffline ||
        pendingQueue.some((p) => p.syncState === "PENDING_SYNC" || p.syncState === "FAILED_RETRYABLE")
      ) {
        void syncOnline();
      }
    }, 10_000);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.clearInterval(interval);
    };
  }, [isOffline, session.isAuthenticated, session.userId, pendingQueue, runQueueSync]);

  const refreshActivePolicy = useCallback(async (updateStartedVersion = false) => {
    try {
      const res = await fetch("/api/policy/active", { cache: "no-store" });
      if (!res.ok) return null;
      const data = (await res.json()) as ActivePolicyClientPayload;
      setActivePolicy(data);
      setStartedPolicyVersionId((prev) =>
        updateStartedVersion || !prev ? data.version.version_id : prev
      );
      return data;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    void refreshActivePolicy(true);
  }, [refreshActivePolicy]);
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
  const [autoSync, setAutoSync] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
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
  const pendingScrollToDetailRef = useRef(false);
  const lookupSeqRef = useRef(0);
  const lastHandledIdParamRef = useRef<string | null>(null);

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
    if (tabParam === "track" || tabParam === "help" || tabParam === "guide" || tabParam === "submit") {
      setActiveTab(tabParam);
    }
    if (deptParam) {
      setPreselectedDept(deptParam);
    }
    if (categoryParam) {
      setOverrideCategoryId(categoryParam);
    }
    if (textParam) {
      setComplaintText((prev) => prev || textParam);
    }
    if (talukaParam) {
      setTaluka((prev) => prev || talukaParam);
    }
    if (idParam) {
      setActiveTab("track");
      if (isAuthenticated && idParam !== lastHandledIdParamRef.current) {
        lastHandledIdParamRef.current = idParam;
        lookupCase(idParam);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tabParam, idParam, deptParam, categoryParam, textParam, talukaParam, isAuthenticated]);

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

  async function loadMyHistory(targetPage = 1, force = false) {
    if (!isAuthenticated) {
      setMyHistory({ items: [], total: 0, page: 1, totalPages: 1 });
      return;
    }
    setLoadingHistory(true);
    try {
      const url = `/api/grievances/my?page=${targetPage}&pageSize=50`;
      if (force) invalidateClientCache("/api/grievances/my");
      const data = await cachedFetchJson<{
        items: GrievanceRecord[];
        total: number;
        page: number;
        totalPages: number;
      }>(url, 15_000);
      setMyHistory(data);
    } catch {
      // keep existing history on transient error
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
      cachedFetchJson<{
        talukas?: string[];
        categories?: CategoryRecord[];
        departments?: DepartmentRecord[];
      }>("/api/meta", 60_000)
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

  async function queueCurrentSubmissionOffline(reason: string) {
    if (!session.userId) {
      setSubmitError("Please sign in to save and queue your complaint offline.");
      return;
    }
    const queueId = `QUEUE-${clientSubmissionId}`;
    const res = await enqueueOfflineSubmission({
      draftId: queueId,
      citizenUserId: session.userId,
      clientSubmissionId,
      complaintText,
      language: lang,
      taluka,
      locality,
      selectedGisLocation,
      categoryId: overrideCategoryId || preview?.category.category_id || "",
      citizenName,
      citizenContact,
      policyVersionId: startedPolicyVersionId,
      answersJson: policyAnswers,
      evidenceFiles: filesToOfflineBlobs(files),
      createdAt: draftSavedAt ?? Date.now(),
      updatedAt: Date.now(),
    });
    if (activeDraftId) {
      await discardCitizenDraft(activeDraftId, session.userId);
    }
    if (!res.ok && res.errorCode === "QUOTA_EXCEEDED") {
      setStorageWarning(res.message ?? "Device storage full; attachments could not be queued.");
    }
    await refreshOfflineQueue();
    setPreview(null);
    setLivePreview(null);
    setComplaintText("");
    setTaluka("");
    setLocality("");
    setCitizenName("");
    setCitizenContact("");
    setFiles([]);
    setOverrideCategoryId("");
    setPolicyAnswers({});
    setPolicyConflictNotice(null);
    setDraftSavedAt(null);
    setClientSubmissionId(createClientSubmissionId());
    notify("info", reason);
  }

  async function handleConfirmSubmit() {
    if (submittingRef.current || submitting) return;
    setSubmitError(null);
    submittingRef.current = true;
    setSubmitting(true);
    try {
      const reachable = await checkBackendReachable();
      if (!reachable) {
        setIsOffline(true);
        await queueCurrentSubmissionOffline(
          "You're offline. Your complaint and attachments are queued locally and will submit automatically when connected."
        );
        return;
      }

      const form = new FormData();
      form.append("complaintText", complaintText);
      form.append("language", lang);
      form.append("taluka", taluka);
      form.append("locality", locality);
      if (selectedGisLocation) {
        form.append("lat", String(selectedGisLocation.lat));
        form.append("lng", String(selectedGisLocation.lng));
        form.append("resolvedAddress", selectedGisLocation.resolvedAddress);
        if (selectedGisLocation.wardName) form.append("wardName", selectedGisLocation.wardName);
        form.append("locationMethod", selectedGisLocation.locationMethod);
        form.append("locationSelectedAt", selectedGisLocation.locationSelectedAt);
      }
      if (overrideCategoryId || preview?.category.category_id) {
        form.append("categoryId", overrideCategoryId || preview!.category.category_id);
      }
      if (citizenName) form.append("citizenName", citizenName);
      if (citizenContact) form.append("citizenContact", citizenContact);
      if (startedPolicyVersionId) form.append("policyVersionId", startedPolicyVersionId);
      form.append("answersJson", JSON.stringify(policyAnswers));
      form.append("clientSubmissionId", clientSubmissionId);
      form.append("confirmed", "true");
      for (const f of files) {
        form.append("attachments", f);
      }

      const res = await fetch("/api/grievances", {
        method: "POST",
        body: form,
      });
      if (res.status >= 500) {
        await queueCurrentSubmissionOffline(
          "Server temporarily unavailable. Your complaint is safely queued locally for automatic retry."
        );
        return;
      }
      const data = await res.json();
      if (res.status === 409 && data.code === "POLICY_VERSION_CHANGED") {
        await refreshActivePolicy(true);
        const highlighted = [
          ...(Array.isArray(data.missingFields) ? data.missingFields : []),
          ...(Array.isArray(data.invalidFields)
            ? data.invalidFields.map((x: { field_id: string }) => x.field_id)
            : []),
        ];
        setPolicyConflictNotice({
          message:
            data.error ||
            "The active policy was updated while you were drafting. Your answers and files are preserved—please review the highlighted fields.",
          highlightedFields: highlighted,
        });
        setPreview(null);
        setSubmitError(null);
      } else if (!res.ok) {
        setSubmitError(data.error ?? "Failed to submit grievance.");
      } else {
        setSubmittedReceipt({
          grievanceId: data.grievanceId,
          status: data.status,
          incidentId: data.incidentId,
          traceId: data.traceId ?? null,
        });
        if (activeDraftId && session.userId) {
          await discardCitizenDraft(activeDraftId, session.userId);
        }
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
        setPolicyAnswers({});
        setPolicyConflictNotice(null);
        setDraftSavedAt(null);
        setClientSubmissionId(createClientSubmissionId());
        void refreshActivePolicy(true);
        loadMyHistory(1);
      }
    } catch {
      setIsOffline(true);
      await queueCurrentSubmissionOffline(
        "Connection dropped during submission. Your complaint is queued locally and will retry automatically with the same submission ID."
      );
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  }

  async function lookupCase(idToLookup: string, options?: { silent?: boolean }) {
    const silent = Boolean(options?.silent);
    let cleanId = idToLookup.trim().toUpperCase().replace(/\s+/g, "-");
    if (/^\d+$/.test(cleanId)) {
      cleanId = `GRV-${cleanId.padStart(5, "0")}`;
    } else if (/^GRV\d+$/.test(cleanId)) {
      cleanId = `GRV-${cleanId.slice(3).padStart(5, "0")}`;
    }
    if (!cleanId) return;
    const reqSeq = silent ? lookupSeqRef.current : ++lookupSeqRef.current;
    if (!silent) {
      lastHandledIdParamRef.current = cleanId;
      setTrackId(cleanId);
      setTrackError(null);
      setDisputeMsg(null);
      setTracking(true);
    }
    try {
      const res = await fetch(`/api/grievances/${encodeURIComponent(cleanId)}`, {
        cache: "no-store",
      });
      const data = await res.json();
      if (!silent && reqSeq !== lookupSeqRef.current) return;
      if (!res.ok) {
        if (!silent) {
          setTrackedCase(null);
          const errMsg = data.error ?? "Grievance not found.";
          setTrackError(errMsg);
          notify("error", `${cleanId}: ${errMsg}`);
        }
      } else {
        setTrackedCase(data);
        setLastSyncedAt(new Date().toISOString());
        if (!silent) {
          const resolvedId = String(data.grievance.grievance_id || cleanId);
          lastHandledIdParamRef.current = resolvedId;
          saveRecentSearch(cleanId);
          if (typeof window !== "undefined") {
            const url = `/citizen?tab=track&id=${encodeURIComponent(resolvedId)}`;
            window.history.replaceState(null, "", url);
          }
          notify(
            data.grievance.status === "Resolved" || data.grievance.status === "Closed"
              ? "success"
              : "info",
            `${data.grievance.grievance_id} loaded — Status: ${data.grievance.status}`
          );
          pendingScrollToDetailRef.current = true;
        }
      }
    } catch {
      if (!silent && reqSeq === lookupSeqRef.current) {
        setTrackError("Network error while fetching case.");
        notify("error", "Network error while fetching case details.");
      }
    } finally {
      if (!silent && reqSeq === lookupSeqRef.current) setTracking(false);
    }
  }

  useEffect(() => {
    if (!tracking && trackedCase && pendingScrollToDetailRef.current) {
      pendingScrollToDetailRef.current = false;
      scrollElementIntoMobileView(trackedResultRef.current);
    }
  }, [tracking, trackedCase]);

  useEffect(() => {
    if (!autoSync || activeTab !== "track" || !trackedCase?.grievance.grievance_id) return;
    const id = trackedCase.grievance.grievance_id;
    const timer = setInterval(() => {
      lookupCase(id, { silent: true });
    }, 30_000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoSync, activeTab, trackedCase?.grievance.grievance_id, isAuthenticated]);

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

  async function handleCitizenFeedback(rating: number, comment: string) {
    if (!trackedCase) return { ok: false, error: "No complaint selected." };
    const res = await fetch(
      `/api/grievances/${encodeURIComponent(trackedCase.grievance.grievance_id)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CITIZEN_FEEDBACK",
          rating,
          note: comment.trim() || undefined,
        }),
      }
    );
    const data = await res.json();
    if (res.ok) {
      notify("success", `Thank you! Rated ${rating}/5 stars.`);
      await lookupCase(trackedCase.grievance.grievance_id, { silent: true });
      return { ok: true };
    }
    const errMsg = data.error ?? "Unable to save feedback.";
    notify("error", errMsg);
    return { ok: false, error: errMsg };
  }

  async function handleCitizenReminder(note: string) {
    if (!trackedCase) return { ok: false, error: "No complaint selected." };
    const res = await fetch(
      `/api/grievances/${encodeURIComponent(trackedCase.grievance.grievance_id)}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "CITIZEN_REMINDER",
          note: note.trim() || undefined,
        }),
      }
    );
    const data = await res.json();
    if (res.ok) {
      notify("success", "Status reminder logged for the assigned department.");
      await lookupCase(trackedCase.grievance.grievance_id, { silent: true });
      return { ok: true };
    }
    const errMsg = data.error ?? "Unable to send reminder.";
    notify("error", errMsg);
    return { ok: false, error: errMsg };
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
  const isGuestGate = !isAuthenticated && (activeTab === "submit" || activeTab === "track");

  const guestGateCopy = {
    en: {
      badge: "Nanded District • Citizen Portal",
      titleTrack: "Sign In to Track Your Complaints",
      titleSubmit: "Sign In Required to Submit a Complaint",
      descTrack:
        "For citizen privacy, you can view and track only complaints submitted from your own verified citizen account.",
      descSubmit:
        "Sign in or create a free citizen account to submit your grievance, attach evidence, and track live officer updates.",
      highlights: [
        "Private Citizen Profile",
        "Live Officer Updates",
        "English · हिंदी · मराठी",
      ],
      loginBtn: "Login to Continue",
      signupBtn: "Create Citizen Account",
      guideLink: "Help & Guide",
      howLink: "How It Works",
    },
    hi: {
      badge: "नांदेड़ जिला • नागरिक पोर्टल",
      titleTrack: "अपनी शिकायतें ट्रैक करने के लिए लॉगिन करें",
      titleSubmit: "शिकायत दर्ज करने के लिए लॉगिन आवश्यक है",
      descTrack:
        "नागरिक गोपनीयता के लिए, आप केवल अपने सत्यापित नागरिक खाते से दर्ज शिकायतें देख और ट्रैक कर सकते हैं।",
      descSubmit:
        "शिकायत दर्ज करने, फ़ोटो/दस्तावेज़ जोड़ने और अधिकारी अपडेट ट्रैक करने के लिए लॉगिन करें या नया नागरिक खाता बनाएँ।",
      highlights: [
        "सुरक्षित नागरिक प्रोफ़ाइल",
        "लाइव अधिकारी अपडेट",
        "English · हिंदी · मराठी",
      ],
      loginBtn: "आगे बढ़ने के लिए लॉगिन करें",
      signupBtn: "नागरिक खाता बनाएँ",
      guideLink: "सहायता व गाइड",
      howLink: "यह कैसे काम करता है",
    },
    mr: {
      badge: "नांदेड जिल्हा • नागरी पोर्टल",
      titleTrack: "तुमच्या तक्रारी ट्रॅक करण्यासाठी लॉगिन करा",
      titleSubmit: "तक्रार नोंदवण्यासाठी लॉगिन आवश्यक आहे",
      descTrack:
        "नागरिक गोपनीयतेसाठी, तुम्ही फक्त तुमच्या पडताळलेल्या नागरिक खात्यातून नोंदवलेल्या तक्रारी पाहू आणि ट्रॅक करू शकता.",
      descSubmit:
        "तक्रार नोंदवण्यासाठी, पुरावे जोडण्यासाठी आणि अधिकाऱ्यांचे थेट अपडेट पाहण्यासाठी लॉगिन करा किंवा नवीन नागरिक खाते तयार करा.",
      highlights: [
        "सुरक्षित नागरिक प्रोफाइल",
        "थेट अधिकारी अपडेट",
        "English · हिंदी · मराठी",
      ],
      loginBtn: "पुढे जाण्यासाठी लॉगिन करा",
      signupBtn: "नागरिक खाते तयार करा",
      guideLink: "मदत व मार्गदर्शक",
      howLink: "हे कसे कार्य करते",
    },
  }[lang];

  return (
    <div className="min-h-screen flex flex-col bg-gradient-to-b from-[#FDF8F3] to-[#FAEFE4] text-[#15110E] font-sans antialiased">
      <LandingNavbar
        activePath={activeTab === "guide" || activeTab === "interview" ? "submit" : activeTab}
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
                ? "bg-[#2F6B4F] text-white border-[#24533D]"
                : toast.type === "error"
                  ? "bg-rose-700 text-white border-rose-600"
                  : "bg-[#FFFDFB] text-[#15110E] border-[#E9DDD0]"
            }`}
          >
            {toast.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 text-[#E3EFE6] shrink-0" aria-hidden="true" />
            ) : toast.type === "error" ? (
              <AlertCircle className="w-4 h-4 text-rose-100 shrink-0" aria-hidden="true" />
            ) : (
              <Info className="w-4 h-4 text-[#C24A18] shrink-0" aria-hidden="true" />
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

      {activeTab !== "help" && !isGuestGate && (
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

      <main
        className={
          isGuestGate
            ? "flex-1 flex items-center justify-center max-w-7xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14"
            : `max-w-7xl w-full mx-auto px-4 sm:px-6 pb-14 flex-1 ${
                activeTab === "guide" && !isAuthenticated ? "pt-6" : ""
              }`
        }
      >
        {(isOffline || storageWarning || draftSavedAt || pendingQueue.length > 0) && (
          <div className="mb-4 space-y-2.5">
            {isOffline && (
              <div
                role="status"
                aria-live="polite"
                className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950 font-medium flex items-center gap-2"
              >
                <WifiOff className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                <span>
                  {lang === "mr"
                    ? "तुम्ही सध्या ऑफलाइन आहात. तुमचा तक्रार मसुदा या डिव्हाइसवर जतन केला आहे."
                    : lang === "hi"
                      ? "आप अभी ऑफ़लाइन हैं। आपका शिकायत ड्राफ़्ट इस डिवाइस पर सहेजा गया है।"
                      : "You're currently offline. Your complaint draft is saved on this device."}
                </span>
              </div>
            )}

            {storageWarning && (
              <div
                role="alert"
                className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs text-rose-900 font-medium flex items-center justify-between gap-2"
              >
                <span>{storageWarning}</span>
                <button
                  type="button"
                  onClick={() => setStorageWarning(null)}
                  className="text-rose-700 hover:underline shrink-0 cursor-pointer"
                >
                  {lang === "mr" ? "बंद करा" : lang === "hi" ? "बंद करें" : "Dismiss"}
                </button>
              </div>
            )}

            {draftSavedAt && (
              <div className="rounded-lg border border-[#E9DDD0] bg-[#FFFDFB] px-3.5 py-2 text-[11px] text-[#5D534A] flex flex-wrap items-center justify-between gap-2">
                <span>
                  {lang === "mr"
                    ? `या डिव्हाइसवर स्थानिक मसुदा जतन (${toLocalizedDigits(new Date(draftSavedAt).toLocaleTimeString(), lang)}) • ${formatLocalizedNumber(files.length, lang)} स्थानिक फाइल्स`
                    : lang === "hi"
                      ? `इस डिवाइस पर स्थानीय ड्राफ़्ट सहेजा गया (${toLocalizedDigits(new Date(draftSavedAt).toLocaleTimeString(), lang)}) • ${formatLocalizedNumber(files.length, lang)} स्थानीय फ़ाइलें`
                      : `Local draft saved on this device (${new Date(draftSavedAt).toLocaleTimeString()}) • ${files.length} local file(s)`}
                </span>
                {activeDraftId && (
                  <button
                    type="button"
                    onClick={() => setDiscardConfirmId(activeDraftId)}
                    className="text-rose-700 hover:underline font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />{" "}
                    {lang === "mr" ? "मसुदा काढा" : lang === "hi" ? "ड्राफ़्ट हटाएँ" : "Discard Draft"}
                  </button>
                )}
              </div>
            )}

            {pendingQueue.length > 0 && (
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-bold text-[#142B4A]">
                    {lang === "mr"
                      ? `ऑफलाइन व सिंक रांग (${formatLocalizedNumber(pendingQueue.filter((q) => q.syncState !== "SUBMITTED").length, lang)} प्रलंबित)`
                      : lang === "hi"
                        ? `ऑफ़लाइन व सिंक कतार (${formatLocalizedNumber(pendingQueue.filter((q) => q.syncState !== "SUBMITTED").length, lang)} लंबित)`
                        : `Offline & Sync Queue (${pendingQueue.filter((q) => q.syncState !== "SUBMITTED").length} pending)`}
                  </span>
                  <button
                    type="button"
                    disabled={syncingQueue}
                    onClick={() => void runQueueSync(true)}
                    className="h-7 px-2.5 rounded bg-[#142B4A] hover:bg-[#1D3B63] text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className={`w-3 h-3 ${syncingQueue ? "animate-spin" : ""}`} />
                    {syncingQueue
                      ? lang === "mr"
                        ? "सबमिट होत आहे..."
                        : lang === "hi"
                          ? "सबमिट हो रहा है..."
                          : "Submitting..."
                      : lang === "mr"
                        ? "पुन्हा सिंक करा"
                        : lang === "hi"
                          ? "सिंक पुनः प्रयास करें"
                          : "Retry Sync"}
                  </button>
                </div>
                <div className="space-y-1.5">
                  {pendingQueue.map((q) => (
                    <div
                      key={q.draftId}
                      className="rounded border border-slate-200 bg-white px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-[#15110E] truncate">
                          {q.complaintText.slice(0, 70) ||
                            (lang === "mr" ? "शीर्षकहीन तक्रार" : lang === "hi" ? "शीर्षकहीन शिकायत" : "Untitled complaint")}
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          {q.syncState === "SUBMITTED" && q.grievanceId
                            ? lang === "mr"
                              ? `नोंदवलेले: ${q.grievanceId}`
                              : lang === "hi"
                                ? `दर्ज: ${q.grievanceId}`
                                : `Submitted: ${q.grievanceId}`
                            : q.syncState === "SYNCING"
                              ? lang === "mr"
                                ? "तुमची तक्रार सुरक्षितपणे सबमिट होत आहे..."
                                : lang === "hi"
                                  ? "आपकी शिकायत सुरक्षित रूप से सबमिट हो रही है..."
                                  : "Submitting your complaint securely..."
                              : q.syncState === "REQUIRES_USER_ACTION"
                                ? q.lastError ||
                                  (lang === "mr"
                                    ? "सबमिशनपूर्वी कार्यवाही आवश्यक आहे."
                                    : lang === "hi"
                                      ? "सबमिशन से पहले कार्रवाई आवश्यक है।"
                                      : "Action required before submission.")
                                : q.syncState === "FAILED_FINAL"
                                  ? q.lastError ||
                                    (lang === "mr"
                                      ? "सबमिशन अयशस्वी."
                                      : lang === "hi"
                                        ? "सबमिशन विफल।"
                                        : "Submission failed.")
                                  : lang === "mr"
                                    ? `कनेक्शनची प्रतीक्षा (प्रयत्न: ${formatLocalizedNumber(q.retryCount, lang)})`
                                    : lang === "hi"
                                      ? `कनेक्शन की प्रतीक्षा (प्रयास: ${formatLocalizedNumber(q.retryCount, lang)})`
                                      : `Waiting for connection (retries: ${q.retryCount})`}
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        {q.syncState !== "SUBMITTED" && (
                          <button
                            type="button"
                            onClick={async () => {
                              setComplaintText(q.complaintText);
                              setTaluka(q.taluka);
                              setLocality(q.locality);
                              setSelectedGisLocation(q.selectedGisLocation);
                              setOverrideCategoryId(q.categoryId);
                              setCitizenName(q.citizenName);
                              setCitizenContact(q.citizenContact);
                              setPolicyAnswers(q.answersJson ?? {});
                              setClientSubmissionId(q.clientSubmissionId);
                              if (q.evidenceFiles?.length) {
                                setFiles(offlineBlobsToFiles(q.evidenceFiles));
                              }
                              if (q.policyConflictFields?.length) {
                                await refreshActivePolicy(true);
                                setPolicyConflictNotice({
                                  message:
                                    q.lastError ||
                                    (lang === "mr"
                                      ? "पुन्हा सबमिट करण्यापूर्वी ठळक केलेले रकाने तपासा."
                                      : lang === "hi"
                                        ? "पुनः सबमिट करने से पहले हाइलाइट किए गए फ़ील्ड जांचें।"
                                        : "Please review the highlighted fields before resubmitting."),
                                  highlightedFields: q.policyConflictFields,
                                });
                              }
                              if (session.userId) {
                                await discardCitizenDraft(q.draftId, session.userId);
                                await refreshOfflineQueue();
                              }
                              setActiveTab("submit");
                            }}
                            className="h-7 px-2.5 rounded border border-slate-200 bg-[#F8FAFC] hover:bg-slate-100 text-[11px] font-semibold cursor-pointer"
                          >
                            {lang === "mr" ? "संपादन सुरू ठेवा" : lang === "hi" ? "संपादन जारी रखें" : "Continue Editing"}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setDiscardConfirmId(q.draftId)}
                          className="h-7 px-2 rounded text-rose-700 hover:bg-rose-50 text-[11px] font-semibold cursor-pointer"
                        >
                          {lang === "mr" ? "काढा" : lang === "hi" ? "हटाएँ" : "Remove"}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <ConfirmDialog
              open={Boolean(discardConfirmId)}
              title={
                lang === "mr"
                  ? "स्थानिक तक्रार मसुदा काढायचा का?"
                  : lang === "hi"
                    ? "स्थानीय शिकायत ड्राफ़्ट हटाएँ?"
                    : "Discard Local Complaint Data?"
              }
              description={
                lang === "mr"
                  ? "यामुळे तुमच्या डिव्हाइसवरील हा असिंक केलेला मसुदा आणि जतन केलेली कागदपत्रे कायमची काढली जातील."
                  : lang === "hi"
                    ? "इससे आपके डिवाइस से यह असिंक ड्राफ़्ट और संलग्न फ़ाइलें स्थायी रूप से हट जाएँगी।"
                    : "This will permanently delete this unsynchronized local draft and its cached attachments from your device."
              }
              confirmLabel={lang === "mr" ? "मसुदा काढा" : lang === "hi" ? "ड्राफ़्ट हटाएँ" : "Discard Local Data"}
              tone="danger"
              onCancel={() => setDiscardConfirmId(null)}
              onConfirm={async () => {
                if (discardConfirmId && session.userId) {
                  await discardCitizenDraft(discardConfirmId, session.userId);
                  if (discardConfirmId === activeDraftId) {
                    setComplaintText("");
                    setTaluka("");
                    setLocality("");
                    setFiles([]);
                    setPolicyAnswers({});
                    setDraftSavedAt(null);
                  }
                  await refreshOfflineQueue();
                }
                setDiscardConfirmId(null);
              }}
            />
          </div>
        )}
        {activeTab === "interview" ? (
          <VirtualInterviewerWorkspace
            initialLanguage={lang}
            isAuthenticated={isAuthenticated}
            talukas={talukas}
            categories={categories}
            departments={departments}
            onSubmitted={(receipt) => {
              setSubmittedReceipt(receipt);
              setPreview(null);
              setActiveTab("submit");
              notify("success", `Complaint ${receipt.grievanceId} submitted via AI Virtual Interviewer!`);
            }}
            onExit={() => setActiveTab("submit")}
          />
        ) : activeTab === "help" ? (
          <HelpSupportSection
            t={t}
            lang={lang}
            isAuthenticated={isAuthenticated}
            categories={categories}
            onSwitchToTrack={() => setActiveTab("track")}
            onSwitchToSubmit={() => setActiveTab("submit")}
          />
        ) : activeTab === "guide" ? (
          <CitizenGuideSection
            lang={lang}
            isAuthenticated={isAuthenticated}
            onSwitchToSubmit={() => setActiveTab("submit")}
            onSwitchToTrack={() => setActiveTab("track")}
          />
        ) : isGuestGate ? (
          <section className="w-full max-w-xl mx-auto rounded-[24px] border border-[#E9DDD0] bg-[#FFFDFB] p-7 sm:p-10 text-center space-y-5 shadow-[0_14px_36px_rgba(120,80,40,0.10)] animate-fade-slide-up">
            {/* Quick Submit / Track Switch */}
            <div className="inline-flex items-center p-1 rounded-xl bg-[#FDF8F3] border border-[#E9DDD0] gap-1">
              <button
                type="button"
                onClick={() => setActiveTab("submit")}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  activeTab === "submit"
                    ? "bg-[#C24A18] text-white shadow-2xs"
                    : "text-[#4A423B] hover:text-[#15110E] hover:bg-[#F7ECDF]"
                }`}
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.submitCta}</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("track")}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                  activeTab === "track"
                    ? "bg-[#C24A18] text-white shadow-2xs"
                    : "text-[#4A423B] hover:text-[#15110E] hover:bg-[#F7ECDF]"
                }`}
              >
                <Search className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.trackCta}</span>
              </button>
            </div>

            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-[11px] font-semibold text-[#15110E]">
              <ShieldCheck className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
              <span>{guestGateCopy.badge}</span>
            </div>

            <div className="w-14 h-14 rounded-2xl bg-[#FCEEE5] border border-[#E8D7C3] text-[#C24A18] flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" aria-hidden="true" />
            </div>

            <div className="space-y-2">
              <h1 className="font-serif text-2xl sm:text-[28px] font-bold text-[#15110E] leading-tight">
                {activeTab === "track" ? guestGateCopy.titleTrack : guestGateCopy.titleSubmit}
              </h1>
              <p className="text-xs sm:text-sm text-[#6B615A] leading-relaxed max-w-md mx-auto">
                {activeTab === "track" ? guestGateCopy.descTrack : guestGateCopy.descSubmit}
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              {guestGateCopy.highlights.map((item) => (
                <span
                  key={item}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FDF8F3] border border-[#E9DDD0] text-[11px] font-medium text-[#4A423B]"
                >
                  <CheckCircle2 className="w-3 h-3 text-[#1F7A52]" aria-hidden="true" />
                  <span>{item}</span>
                </span>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                href={
                  activeTab === "track"
                    ? "/login?next=%2Fcitizen%3Ftab%3Dtrack"
                    : "/login?next=%2Fcitizen%3Ftab%3Dsubmit"
                }
                className="h-11 inline-flex items-center justify-center gap-2 px-5 rounded-[10px] bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs sm:text-sm font-semibold shadow-[0_6px_16px_rgba(217,86,31,0.24)] transition-colors"
              >
                <LogIn className="w-4 h-4" aria-hidden="true" />
                <span>{guestGateCopy.loginBtn} →</span>
              </Link>
              <Link
                href={
                  activeTab === "track"
                    ? "/signup?next=%2Fcitizen%3Ftab%3Dtrack"
                    : "/signup?next=%2Fcitizen%3Ftab%3Dsubmit"
                }
                className="h-11 inline-flex items-center justify-center gap-2 px-5 rounded-[10px] border border-[#E5D6C6] bg-[#FFFDFB] hover:bg-[#FBF4EC] hover:border-[#C24A18] text-[#2B2420] text-xs sm:text-sm font-semibold transition-colors"
              >
                <UserPlus className="w-4 h-4 text-[#C24A18]" aria-hidden="true" />
                <span>{guestGateCopy.signupBtn}</span>
              </Link>
            </div>

            <div className="pt-3 border-t border-[#EFE5DA] flex flex-wrap items-center justify-center gap-5 text-xs font-medium text-[#6B615A]">
              <button
                type="button"
                onClick={() => setActiveTab("guide")}
                className="inline-flex items-center gap-1.5 hover:text-[#C24A18] transition-colors cursor-pointer"
              >
                <HelpCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{guestGateCopy.guideLink}</span>
              </button>
              <Link
                href="/citizen?tab=help"
                className="hover:text-[#C24A18] transition-colors"
              >
                {guestGateCopy.howLink} →
              </Link>
            </div>
          </section>
        ) : activeTab === "submit" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8 space-y-5">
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
                    <div className="rounded-xl bg-[#FCEEE5] border border-[#E8D7C3] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#15110E]">
                      <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 shrink-0 text-[#C24A18]" />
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
                        className="font-semibold underline text-[#C24A18] hover:text-[#A63D12] cursor-pointer"
                      >
                        Clear
                      </button>
                    </div>
                  )}

                  <AiImageComplaintPanel
                    isAuthenticated={isAuthenticated}
                    taluka={taluka}
                    locality={locality}
                    citizenName={citizenName}
                    citizenContact={citizenContact}
                    complaintHint={complaintText}
                    onApplyToComplaintForm={({ generatedText, primaryCategoryId, filesToSync }) => {
                      setComplaintText((prev) =>
                        prev.trim()
                          ? `${prev.trim()}\n\n${generatedText}`
                          : generatedText
                      );
                      if (primaryCategoryId) {
                        setOverrideCategoryId(primaryCategoryId);
                      }
                      if (filesToSync && filesToSync.length > 0) {
                        setFiles(filesToSync);
                      }
                      notify("success", "AI Vision detections applied to your complaint form.");
                    }}
                    onSubmittedSuccess={(receipt) => {
                      setSubmittedReceipt({
                        grievanceId: receipt.grievanceId,
                        status: receipt.status,
                        incidentId: receipt.incidentId,
                        traceId: receipt.traceId,
                      });
                      notify("success", `Complaint ${receipt.grievanceId} registered (${receipt.status}).`);
                      loadMyHistory(1, true);
                    }}
                  />

                  <SubmitComplaintForm
                    t={t}
                    lang={lang}
                    onChangeLang={setLang}
                    talukas={talukas}
                    categories={
                      activePolicy?.categories && activePolicy.categories.length > 0
                        ? activePolicy.categories
                        : categories
                    }
                    activePolicy={activePolicy}
                    policyAnswers={policyAnswers}
                    onChangePolicyAnswers={(next) => {
                      setPolicyAnswers(next);
                      setPolicyConflictNotice(null);
                    }}
                    policyConflictNotice={policyConflictNotice}
                    overrideCategoryId={overrideCategoryId}
                    onChangeOverrideCategoryId={setOverrideCategoryId}
                    complaintText={complaintText}
                    onChangeComplaintText={setComplaintText}
                    taluka={taluka}
                    onChangeTaluka={setTaluka}
                    locality={locality}
                    onChangeLocality={setLocality}
                    selectedGisLocation={selectedGisLocation}
                    onSelectGisLocation={setSelectedGisLocation}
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

              <WhatHappensNextTimeline
                lang={lang}
                categories={categories}
                selectedCategoryId={overrideCategoryId || preview?.category.category_id}
              />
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
              isAuthenticated={isAuthenticated}
            />

            <div ref={trackedResultRef} className="scroll-mt-20 md:scroll-mt-0">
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
                    onRefresh={() => lookupCase(trackedCase.grievance.grievance_id)}
                    refreshing={tracking}
                    lang={lang}
                    autoSync={autoSync}
                    onToggleAutoSync={() => setAutoSync((v) => !v)}
                    lastSyncedAt={lastSyncedAt}
                    onSendReminder={handleCitizenReminder}
                    onSubmitFeedback={handleCitizenFeedback}
                    onNotify={notify}
                    isAuthenticated={isAuthenticated}
                  />
                )
              )}
            </div>

            {isAuthenticated ? (
              <MySubmittedCasesDashboard
                t={t}
                myHistory={myHistory}
                loading={loadingHistory}
                selectedId={trackedCase?.grievance.grievance_id ?? ""}
                onSelectCase={(id) => {
                  lookupCase(id);
                }}
                onPageChange={loadMyHistory}
                onSubmitFirst={() => setActiveTab("submit")}
              />
            ) : (
              <div className="rounded-xl bg-[#FFFDFB] border border-[#E9DDD0] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-2xs">
                <div className="space-y-1">
                  <div className="text-sm font-bold text-[#15110E]">
                    Want to see all your submitted complaints in one place?
                  </div>
                  <p className="text-xs text-[#6B615A]">
                    Sign in to your Citizen Profile to view your complaint history, reply to officer queries, or dispute resolutions.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Link
                    href="/login?next=%2Fcitizen%3Ftab%3Dtrack"
                    className="h-9 px-4 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Login</span>
                  </Link>
                  <Link
                    href="/signup?next=%2Fcitizen%3Ftab%3Dtrack"
                    className="h-9 px-4 rounded-lg bg-[#FFFDFB] hover:bg-[#FBF4EC] border border-[#E5D6C6] text-[#2B2420] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-[#C24A18]" aria-hidden="true" />
                    <span>Sign Up</span>
                  </Link>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <LandingFooter />
    </div>
  );
}
