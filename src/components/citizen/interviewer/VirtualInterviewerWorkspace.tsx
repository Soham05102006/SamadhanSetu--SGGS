"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Edit3,
  ImagePlus,
  Loader2,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Avatar2DCanvas } from "@/components/citizen/interviewer/Avatar2DCanvas";
import { InterviewerAvatarDisplay } from "@/components/citizen/interviewer/InterviewerAvatarDisplay";
import { AvatarController } from "@/lib/interviewer/avatar-controller";
import { ModularSpeechProvider } from "@/lib/interviewer/speech-provider";
import { guardFormKeyDown } from "@/lib/keyboard";
import type {
  AvatarState,
  InterviewLanguage,
  InterviewSessionState,
} from "@/lib/interviewer/types";
import type { CategoryRecord, DepartmentRecord } from "@/lib/types";

const SESSION_STORAGE_KEY = "samadhansetu_interviewer_session_id";

const LANG_OPTIONS: Array<{ id: InterviewLanguage; label: string; native: string }> = [
  { id: "en", label: "English", native: "English" },
  { id: "hi", label: "Hindi", native: "हिंदी" },
  { id: "mr", label: "Marathi", native: "मराठी" },
];

export function VirtualInterviewerWorkspace({
  initialLanguage = "en",
  isAuthenticated,
  talukas,
  categories,
  departments,
  onSubmitted,
  onExit,
}: {
  initialLanguage?: InterviewLanguage;
  isAuthenticated: boolean;
  talukas: string[];
  categories: CategoryRecord[];
  departments: DepartmentRecord[];
  onSubmitted: (receipt: {
    grievanceId: string;
    status: string;
    incidentId: string | null;
    traceId?: string | null;
  }) => void;
  onExit: () => void;
}) {
  const controllerRef = useRef<AvatarController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = new AvatarController();
  }
  const speechRef = useRef<ModularSpeechProvider | null>(null);
  if (!speechRef.current) {
    speechRef.current = new ModularSpeechProvider();
  }

  const [language, setLanguage] = useState<InterviewLanguage>(initialLanguage);
  const [sessionState, setSessionState] = useState<InterviewSessionState | null>(null);
  const [avatarState, setAvatarState] = useState<AvatarState>("IDLE");
  const [muted, setMuted] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const [audioStatus, setAudioStatus] = useState<
    "IDLE" | "PREPARING" | "SPEAKING" | "LISTENING" | "PROCESSING" | "AUDIO_ERROR"
  >("IDLE");
  const lastSpokenKeyRef = useRef<string | null>(null);
  const autoListenTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mutedRef = useRef(muted);
  mutedRef.current = muted;

  const [textInput, setTextInput] = useState("");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [vadLevel, setVadLevel] = useState(0);
  const [micStatus, setMicStatus] = useState<
    "READY" | "LISTENING" | "DENIED" | "UNSUPPORTED"
  >("READY");
  const [micMessage, setMicMessage] = useState<string | null>(null);
  const [busyTurn, setBusyTurn] = useState(false);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [lastFailedTurn, setLastFailedTurn] = useState<{ text: string; skip: boolean } | null>(null);
  const pendingMessageIdRef = useRef<string | null>(null);
  const [voiceLabel, setVoiceLabel] = useState<string | null>(null);
  const [avatarConfigLoading, setAvatarConfigLoading] = useState(true);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarValid, setAvatarValid] = useState(false);
  const [avatarImageLoaded, setAvatarImageLoaded] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);

  const loadAvatarStatus = useCallback(async () => {
    setAvatarConfigLoading(true);
    try {
      const res = await fetch("/api/interviewer/avatar", { cache: "no-store" });
      const data = await res.json();
      setAvatarUrl(data.avatarUrl ?? null);
      setAvatarValid(Boolean(data.valid && data.avatarUrl));
      setAvatarError(data.error ?? null);
      if (!data.valid || !data.avatarUrl) {
        setAvatarImageLoaded(false);
      }
    } catch {
      setAvatarUrl(null);
      setAvatarValid(false);
      setAvatarImageLoaded(false);
      setAvatarError("AI Interviewer Avatar Image Required — Please Upload the Girl Avatar Image.");
    } finally {
      setAvatarConfigLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAvatarStatus();
  }, [loadAvatarStatus]);

  // Evidence upload state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const transcriptRef = useRef<HTMLDivElement | null>(null);
  const answerInputRef = useRef<HTMLInputElement | null>(null);
  const [isUserScrolledUp, setIsUserScrolledUp] = useState(false);
  const [evidenceItems, setEvidenceItems] = useState<
    Array<{
      evidenceId: string;
      draftId: string;
      originalName: string;
      previewUrl: string;
      file: File;
    }>
  >([]);
  const [uploadingEvidence, setUploadingEvidence] = useState(false);
  const [evidenceError, setEvidenceError] = useState<string | null>(null);

  // Continuous learning opt-in consent & optional feedback (non-blocking)
  const [learningConsent, setLearningConsent] = useState(false);
  const [feedbackRating, setFeedbackRating] = useState<string | null>(null);
  const [feedbackSent, setFeedbackSent] = useState(false);

  // Confirmation / Edit state
  const [reviewMode, setReviewMode] = useState(false);
  const [editingDraft, setEditingDraft] = useState(false);
  const [draftDescription, setDraftDescription] = useState("");
  const [draftTaluka, setDraftTaluka] = useState("");
  const [draftLocality, setDraftLocality] = useState("");
  const [draftCategoryId, setDraftCategoryId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const syncAvatarState = useCallback((next: AvatarState) => {
    setAvatarState(next);
    controllerRef.current?.setState(next);
  }, []);

  const clearAutoListenTimer = useCallback(() => {
    if (autoListenTimerRef.current) {
      clearTimeout(autoListenTimerRef.current);
      autoListenTimerRef.current = null;
    }
  }, []);

  const beginListening = useCallback(
    async (lang: InterviewLanguage) => {
      const speech = speechRef.current;
      if (!speech) return;
      clearAutoListenTimer();
      speech.stopSpeaking();
      setMicMessage(null);
      setInterimTranscript("");
      setMicStatus("LISTENING");
      setAudioStatus("LISTENING");
      syncAvatarState("LISTENING");

      await speech.startListening(lang, {
        onVadLevel: (lvl) => setVadLevel(lvl),
        onInterim: (txt) => setInterimTranscript(txt),
        onFinal: (txt) => {
          setInterimTranscript("");
          setMicStatus("READY");
          setAudioStatus("PROCESSING");
          void submitTurnRef.current?.(txt, false);
        },
        onError: (code, message) => {
          setMicMessage(message);
          setMicStatus(
            code === "NotAllowedError" || code === "PermissionDeniedError"
              ? "DENIED"
              : code === "UNSUPPORTED"
                ? "UNSUPPORTED"
                : "READY"
          );
          setAudioStatus("IDLE");
          setVadLevel(0);
          syncAvatarState("IDLE");
        },
        onEnd: () => {
          setMicStatus((prev) => (prev === "LISTENING" ? "READY" : prev));
          setAudioStatus((prev) => (prev === "LISTENING" ? "IDLE" : prev));
          setVadLevel(0);
        },
      });
    },
    [clearAutoListenTimer, syncAvatarState]
  );

  const submitTurnRef = useRef<((text: string, skip?: boolean) => Promise<void>) | null>(null);

  const speakPrompt = useCallback(
    async (
      text: string,
      lang: InterviewLanguage,
      endState: AvatarState = "IDLE",
      options?: { force?: boolean; dedupeKey?: string; autoListenAfter?: boolean }
    ) => {
      const ctrl = controllerRef.current;
      const speech = speechRef.current;
      if (!ctrl || !speech) return;

      const key = options?.dedupeKey ?? `${lang}:${text.trim()}`;
      if (!options?.force && lastSpokenKeyRef.current === key) {
        return;
      }
      lastSpokenKeyRef.current = key;
      clearAutoListenTimer();

      await speech.speak(text, lang, {
        onPreparing: () => {
          setAudioStatus("PREPARING");
        },
        onStart: (timeline, vLabel) => {
          setAudioStatus(mutedRef.current ? "IDLE" : "SPEAKING");
          setAvatarState("SPEAKING");
          if (vLabel) setVoiceLabel(vLabel);
          ctrl.startSpeaking(timeline);
        },
        onEnd: () => {
          ctrl.stopSpeaking();
          setAvatarState(endState);
          ctrl.setState(endState);
          setAudioStatus("IDLE");
          if (
            options?.autoListenAfter &&
            endState === "IDLE" &&
            !mutedRef.current &&
            micStatus !== "DENIED" &&
            micStatus !== "UNSUPPORTED"
          ) {
            autoListenTimerRef.current = setTimeout(() => {
              void beginListening(lang);
            }, 100);
          }
        },
        onError: () => {
          ctrl.stopSpeaking();
          setAvatarState(endState);
          ctrl.setState(endState);
          setAudioStatus("AUDIO_ERROR");
        },
      });
    },
    [beginListening, clearAutoListenTimer, micStatus]
  );

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        clearAutoListenTimer();
        speechRef.current?.stopListening();
        speechRef.current?.stopSpeaking();
        setMicStatus((prev) => (prev === "LISTENING" ? "READY" : prev));
        setAudioStatus("IDLE");
        syncAvatarState("IDLE");
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearAutoListenTimer();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [clearAutoListenTimer, syncAvatarState]);

  // Resume existing session on mount if available
  useEffect(() => {
    let active = true;
    const savedId =
      typeof window !== "undefined"
        ? window.sessionStorage.getItem(SESSION_STORAGE_KEY)
        : null;
    if (savedId) {
      fetch(`/api/interviewer/session?sessionId=${encodeURIComponent(savedId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!active || !data?.state) return;
          const st = data.state as InterviewSessionState;
          if (st.status !== "SUBMITTED" && st.status !== "CANCELLED") {
            setSessionState(st);
            setLanguage(st.language);
            if (st.status === "READY_FOR_REVIEW" || st.status === "AWAITING_CONFIRMATION") {
              setReviewMode(true);
              syncAvatarState("COMPLETED");
            }
          }
        })
        .catch(() => undefined);
    }

    return () => {
      active = false;
      speechRef.current?.dispose();
    };
  }, [syncAvatarState]);

  // Populate draft fields when entering review mode
  useEffect(() => {
    if (!sessionState) return;
    const s = sessionState.slots;
    const combined = [
      s.description,
      s.categoryClues ? `Details: ${s.categoryClues}` : "",
      s.duration ? `Duration: ${s.duration}` : "",
      s.affectedPeople ? `Affected: ${s.affectedPeople}` : "",
      s.impact ? `Impact: ${s.impact}` : "",
      s.previousComplaints ? `Prior reports: ${s.previousComplaints}` : "",
    ]
      .filter(Boolean)
      .join(". ");

    setDraftDescription(combined || s.description);
    setDraftTaluka(s.taluka || sessionState.triage?.taluka || "");
    setDraftLocality(s.locality || sessionState.triage?.locality || "");
    setDraftCategoryId(sessionState.triage?.category.category_id || "");
  }, [sessionState]);

  async function handleStartInterview() {
    speechRef.current?.unlockAudio();
    setAudioUnlocked(true);
    lastSpokenKeyRef.current = null;
    setBusyTurn(true);
    setConnectionError(null);
    setAudioStatus("PREPARING");
    syncAvatarState("THINKING");
    try {
      const res = await fetch("/api/interviewer/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "START", language }),
      });
      const json = await res.json();
      if (!res.ok || !json.state) {
        setConnectionError(json.error || "Unable to start interview session.");
        setAudioStatus("IDLE");
        syncAvatarState("ERROR");
        return;
      }
      const st = json.state as InterviewSessionState;
      window.sessionStorage.setItem(SESSION_STORAGE_KEY, st.sessionId);
      setSessionState(st);
      setReviewMode(false);
      await speakPrompt(st.currentPrompt, st.language, "IDLE", {
        force: true,
        dedupeKey: `${st.sessionId}:0:${st.currentPrompt}`,
        autoListenAfter: true,
      });
    } catch {
      setConnectionError("Network error starting interview.");
      setAudioStatus("IDLE");
      syncAvatarState("ERROR");
    } finally {
      setBusyTurn(false);
    }
  }

  async function handleStartNewInterview() {
    if (busyTurn || submitting) return;
    if (sessionState && sessionState.status !== "SUBMITTED" && sessionState.status !== "CANCELLED") {
      await fetch("/api/interviewer/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "CANCEL", sessionId: sessionState.sessionId }),
      }).catch(() => undefined);
    }
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
    setReviewMode(false);
    setEditingDraft(false);
    setTextInput("");
    setConnectionError(null);
    setLastFailedTurn(null);
    pendingMessageIdRef.current = null;
    setEvidenceItems([]);
    setSessionState(null);
    await handleStartInterview();
  }

  async function submitTurn(text: string, skip = false) {
    if (!sessionState || busyTurn) return;
    if (
      sessionState.status === "SUBMITTED" ||
      sessionState.status === "CANCELLED" ||
      sessionState.status === "EXPIRED"
    ) {
      setConnectionError(
        `This interview session is ${sessionState.status.toLowerCase()}. Please start a new interview.`
      );
      return;
    }
    const trimmed = text.trim();
    if (!skip && !trimmed) return;

    clearAutoListenTimer();
    speechRef.current?.stopListening();
    speechRef.current?.stopSpeaking();
    setMicStatus("READY");
    setInterimTranscript("");
    setVadLevel(0);
    setBusyTurn(true);
    setAudioStatus("PROCESSING");
    setConnectionError(null);
    setLastFailedTurn(null);
    syncAvatarState("THINKING");

    if (!pendingMessageIdRef.current) {
      pendingMessageIdRef.current =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random()}`;
    }
    const msgId = pendingMessageIdRef.current;

    const clientT0 = performance.now();
    try {
      const res = await fetch("/api/interviewer/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "TURN",
          sessionId: sessionState.sessionId,
          citizenText: trimmed,
          messageId: msgId,
          skip,
          language,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.state) {
        setConnectionError(json.error || "Failed to process response.");
        setLastFailedTurn({ text: trimmed, skip });
        syncAvatarState("ERROR");
        return;
      }
      pendingMessageIdRef.current = null;
      const st = json.state as InterviewSessionState;
      st.lastLatencyMs = Math.round(performance.now() - clientT0);
      setSessionState(st);
      setLanguage(st.language);
      setTextInput("");
      syncAvatarState("UNDERSTANDING");

      if (st.status === "READY_FOR_REVIEW" || st.status === "AWAITING_CONFIRMATION") {
        setReviewMode(true);
        await speakPrompt(st.currentPrompt, st.language, "COMPLETED", {
          force: true,
          dedupeKey: `${st.sessionId}:${st.messages.length}:${st.currentPrompt}`,
          autoListenAfter: false,
        });
      } else {
        await speakPrompt(st.currentPrompt, st.language, "IDLE", {
          force: true,
          dedupeKey: `${st.sessionId}:${st.messages.length}:${st.currentPrompt}`,
          autoListenAfter: true,
        });
      }
    } catch {
      setConnectionError("Network interruption. Your answer is preserved—click Retry to send.");
      setLastFailedTurn({ text: trimmed, skip });
      setAudioStatus("IDLE");
      syncAvatarState("ERROR");
    } finally {
      setBusyTurn(false);
    }
  }

  submitTurnRef.current = submitTurn;

  async function handleLanguageChange(nextLang: InterviewLanguage) {
    setLanguage(nextLang);
    if (!sessionState) return;
    setBusyTurn(true);
    try {
      const res = await fetch("/api/interviewer/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "SWITCH_LANGUAGE",
          sessionId: sessionState.sessionId,
          language: nextLang,
        }),
      });
      const json = await res.json();
      if (res.ok && json.state) {
        const st = json.state as InterviewSessionState;
        setSessionState(st);
        await speakPrompt(st.currentPrompt, nextLang, "IDLE", {
          force: true,
          dedupeKey: `${st.sessionId}:lang:${nextLang}:${st.currentPrompt}`,
          autoListenAfter: true,
        });
      }
    } finally {
      setBusyTurn(false);
    }
  }

  async function handleToggleMic() {
    const speech = speechRef.current;
    if (!speech || !sessionState || busyTurn) return;

    speech.unlockAudio();
    setAudioUnlocked(true);

    if (micStatus === "LISTENING") {
      clearAutoListenTimer();
      speech.stopListening();
      setMicStatus("READY");
      setAudioStatus("IDLE");
      setVadLevel(0);
      syncAvatarState("IDLE");
      return;
    }

    await beginListening(language);
  }

  async function handleConfirmSubmit() {
    if (!sessionState || submitting) return;
    if (!isAuthenticated) {
      setSubmitError("Please sign in as a citizen before submitting your grievance.");
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      const activeDraft =
        sessionState.grievances?.[sessionState.activeDraftIndex ?? 0];
      const form = new FormData();
      form.append("action", "SUBMIT");
      form.append("sessionId", sessionState.sessionId);
      if (activeDraft?.draftId) form.append("draftId", activeDraft.draftId);
      form.append("complaintText", draftDescription.trim());
      form.append("language", language);
      form.append("taluka", draftTaluka || "Nanded");
      form.append("locality", draftLocality || "Reported via Virtual Interviewer");
      if (draftCategoryId) form.append("categoryId", draftCategoryId);
      for (const ev of evidenceItems) {
        form.append("attachments", ev.file);
      }

      const res = await fetch("/api/interviewer/session", {
        method: "POST",
        body: form,
      });
      const json = await res.json();
      if (!res.ok) {
        setSubmitError(json.error || "Failed to submit complaint.");
        return;
      }
      if (json.state) {
        setSessionState(json.state as InterviewSessionState);
      }
      if (learningConsent) {
        await fetch("/api/interviewer/learning", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId: sessionState.sessionId,
            consentGranted: true,
            citizenRating: feedbackRating ?? undefined,
            source: "citizen_interview",
          }),
        }).catch(() => undefined);
      }
      window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
      speechRef.current?.dispose();
      onSubmitted({
        grievanceId: json.grievanceId,
        status: json.status,
        incidentId: json.incidentId ?? null,
        traceId: json.traceId ?? null,
      });
    } catch {
      setSubmitError("Network error submitting complaint. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUploadEvidenceFiles(files: FileList | null) {
    if (!files || files.length === 0 || !sessionState) return;
    setUploadingEvidence(true);
    setEvidenceError(null);
    const activeDraftId =
      sessionState.grievances?.[sessionState.activeDraftIndex ?? 0]?.draftId ||
      "DRF-1";

    try {
      for (const file of Array.from(files)) {
        const fd = new FormData();
        fd.append("sessionId", sessionState.sessionId);
        fd.append("draftId", activeDraftId);
        fd.append("file", file);
        const res = await fetch("/api/interviewer/evidence", {
          method: "POST",
          body: fd,
        });
        const json = await res.json();
        if (!res.ok) {
          setEvidenceError(json.error || `Failed to upload ${file.name}`);
        } else if (json.evidence) {
          const previewUrl = URL.createObjectURL(file);
          setEvidenceItems((prev) => [
            ...prev,
            {
              evidenceId: String(json.evidence.evidenceId),
              draftId: activeDraftId,
              originalName: String(json.evidence.originalName),
              previewUrl,
              file,
            },
          ]);
        }
      }
    } catch {
      setEvidenceError("Network error uploading evidence image.");
    } finally {
      setUploadingEvidence(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function handleRemoveEvidence(evidenceId: string) {
    if (!sessionState) return;
    await fetch(
      `/api/interviewer/evidence?sessionId=${encodeURIComponent(
        sessionState.sessionId
      )}&evidenceId=${encodeURIComponent(evidenceId)}`,
      { method: "DELETE" }
    );
    setEvidenceItems((prev) => {
      const target = prev.find((p) => p.evidenceId === evidenceId);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.evidenceId !== evidenceId);
    });
  }

  const messageCount = sessionState?.messages?.length ?? 0;
  useEffect(() => {
    if (!messageCount || isUserScrolledUp) return;
    const container = transcriptRef.current;
    if (container) {
      container.scrollTo({ top: container.scrollHeight, behavior: "smooth" });
    }
    if (typeof window !== "undefined" && window.innerWidth < 1024) {
      answerInputRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [messageCount, isUserScrolledUp]);

  const predictedCat = useMemo(() => {
    const id = draftCategoryId || sessionState?.triage?.category.category_id;
    return categories.find((c) => c.category_id === id) ?? sessionState?.triage?.category ?? null;
  }, [draftCategoryId, categories, sessionState?.triage]);

  const predictedDept = useMemo(() => {
    if (!predictedCat) return null;
    return (
      departments.find((d) => d.department_id === predictedCat.responsible_department_id) ?? null
    );
  }, [predictedCat, departments]);

  return (
    <section className="max-w-6xl w-full mx-auto px-4 sm:px-6 pb-10 space-y-4">
      {/* TOP BAR */}
      <div className="bg-[#FFFDFB] rounded-2xl border border-[#E9DDD0] p-4 shadow-[0_6px_24px_rgba(120,80,40,0.06)] flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FCEEE5] border border-[#E8D7C3] flex items-center justify-center text-[#D9561F]">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="font-serif text-lg font-bold text-[#15110E]">
                AI Virtual Grievance Interviewer
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-[#F7ECDF] border border-[#E8D7C3] text-[10px] font-semibold text-[#C24A18]">
                AI Assistant • No Camera Required
              </span>
            </div>
            <div className="text-xs text-[#7A7068] flex flex-wrap items-center gap-3 mt-0.5">
              <span>Progress: {sessionState?.completionPct ?? 0}%</span>
              {sessionState?.lastLatencyMs != null && (
                <span>Response Latency: {sessionState.lastLatencyMs} ms</span>
              )}
              <span>Mic: {micStatus}</span>
              {voiceLabel && <span>Voice: {voiceLabel}</span>}
              {sessionState && sessionState.grievances?.length > 1 && (
                <span className="font-semibold text-[#C24A18]">
                  Issue {(sessionState.activeDraftIndex ?? 0) + 1} of {sessionState.grievances.length}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Language Selector */}
          <div className="inline-flex rounded-xl bg-[#F7ECDF] p-0.5 border border-[#E8D7C3]">
            {LANG_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => void handleLanguageChange(opt.id)}
                className={`px-2.5 py-1.5 rounded-[10px] text-xs font-semibold transition cursor-pointer ${
                  language === opt.id
                    ? "bg-[#D9561F] text-white"
                    : "text-[#4A423B] hover:text-[#15110E]"
                }`}
              >
                {opt.native}
              </button>
            ))}
          </div>

          {sessionState && (
            <button
              type="button"
              onClick={() => {
                speechRef.current?.stopSpeaking();
                speechRef.current?.stopListening();
                window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
                setSessionState(null);
                setReviewMode(false);
                setEvidenceItems([]);
                syncAvatarState("IDLE");
              }}
              className="px-3 py-1.5 rounded-[10px] border border-[#E5D6C6] bg-[#FFFDFB] text-xs font-semibold text-[#C24A18] hover:bg-[#FCEEE5] inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              New Interview
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              speechRef.current?.dispose();
              onExit();
            }}
            className="px-3 py-1.5 rounded-[10px] border border-[#E5D6C6] bg-[#FFFDFB] text-xs font-semibold text-[#15110E] hover:bg-[#F7ECDF] inline-flex items-center gap-1"
          >
            <X className="w-3.5 h-3.5" />
            Exit Interview
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      {sessionState && (
        <div className="w-full h-1.5 rounded-full bg-[#F7ECDF] overflow-hidden">
          <div
            className="h-full bg-[#D9561F] transition-all duration-300"
            style={{ width: `${sessionState.completionPct}%` }}
          />
        </div>
      )}

      {!sessionState ? (
        /* PRE-INTERVIEW LAUNCH CARD */
        <div className="bg-[#FFFDFB] rounded-2xl border border-[#E9DDD0] p-6 sm:p-8 shadow-sm grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-6 h-[340px] rounded-2xl bg-gradient-to-b from-[#FDF8F3] to-[#F7ECDF] border border-[#E9DDD0] overflow-hidden">
            {avatarValid && avatarUrl ? (
              <InterviewerAvatarDisplay
                avatarUrl={avatarUrl}
                avatarValid={avatarValid}
                avatarError={avatarError}
                avatarState={avatarState}
                loading={avatarConfigLoading}
                onImageLoaded={() => setAvatarImageLoaded(true)}
                onImageError={() => {
                  setAvatarValid(false);
                  setAvatarImageLoaded(false);
                  setAvatarUrl(null);
                  setAvatarError(null);
                }}
              />
            ) : (
              <Avatar2DCanvas controller={controllerRef.current} />
            )}
          </div>
          <div className="lg:col-span-6 space-y-4">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#E3EFE6] text-[#2F6B4F] text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              Privacy-First: Camera is NEVER accessed
            </div>
            <h3 className="font-serif text-2xl font-bold text-[#15110E]">
              Speak or Type Your Grievance Naturally
            </h3>
            <p className="text-sm text-[#4A423B] leading-relaxed">
              Our virtual help-desk representative will ask short, relevant follow-up
              questions in <strong>English</strong>, <strong>हिंदी</strong>, or{" "}
              <strong>मराठी</strong>, identify the right department using Samadhan Setu AI,
              and prepare a structured complaint for your confirmation.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                disabled={busyTurn}
                onClick={() => void handleStartInterview()}
                className="px-5 py-3 rounded-[10px] bg-[#D9561F] hover:bg-[#C24A18] disabled:bg-slate-300 disabled:cursor-not-allowed text-white text-sm font-semibold shadow-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <Sparkles className="w-4 h-4" />
                {busyTurn ? "Starting Interview..." : "Start Guided Interview"}
              </button>
              <button
                type="button"
                onClick={() => {
                  speechRef.current?.unlockAudio();
                  setAudioUnlocked(true);
                }}
                className={`px-4 py-3 rounded-[10px] border text-xs font-semibold inline-flex items-center gap-1.5 transition cursor-pointer ${
                  audioUnlocked
                    ? "border-emerald-200 bg-[#E3EFE6] text-[#2F6B4F]"
                    : "border-[#E5D6C6] bg-[#FBF4EC] text-[#15110E] hover:border-[#C24A18]"
                }`}
              >
                <Volume2 className="w-4 h-4" />
                {audioUnlocked ? "Interview Audio Enabled" : "Enable Interview Audio"}
              </button>
              <span className="text-xs text-[#7A7068]">
                Microphone optional • Text input supported
              </span>
            </div>
          </div>
        </div>
      ) : reviewMode ? (
        /* CITIZEN CONFIRMATION & EDIT SCREEN */
        <div className="bg-[#FFFDFB] rounded-2xl border border-[#E9DDD0] p-6 space-y-5 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E9DDD0] pb-4">
            <div>
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2F6B4F] bg-[#E3EFE6] px-2.5 py-1 rounded-full mb-2">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Interview Complete — Ready for Citizen Confirmation
              </div>
              <h3 className="font-serif text-xl font-bold text-[#15110E]">
                Review Your Structured Grievance Draft
              </h3>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setEditingDraft((v) => !v)}
                className="px-3.5 py-2 rounded-[10px] border border-[#E5D6C6] bg-[#FBF4EC] text-xs font-semibold text-[#15110E] inline-flex items-center gap-1.5"
              >
                <Edit3 className="w-3.5 h-3.5" />
                {editingDraft ? "Done Editing" : "Edit Complaint"}
              </button>
              <button
                type="button"
                disabled={busyTurn || submitting}
                onClick={() => void handleStartNewInterview()}
                className="px-3.5 py-2 rounded-[10px] border border-[#E5D6C6] bg-white text-xs font-semibold text-[#4A423B] inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Start New Interview
              </button>
              <button
                type="button"
                onClick={() => {
                  setReviewMode(false);
                  syncAvatarState("IDLE");
                }}
                className="px-3.5 py-2 rounded-[10px] border border-[#E5D6C6] bg-white text-xs font-semibold text-[#4A423B] inline-flex items-center gap-1.5"
              >
                Continue Interview
              </button>
            </div>
          </div>

          {!isAuthenticated && (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-wrap items-center justify-between gap-2">
              <span>
                Please sign in with your citizen account to submit this grievance to the official queue.
              </span>
              <Link
                href="/login?role=citizen"
                className="px-3 py-1.5 rounded-lg bg-[#D9561F] text-white font-semibold"
              >
                Citizen Sign In
              </Link>
            </div>
          )}

          {submitError && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-800">
              {submitError}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 text-xs">
            <div className="lg:col-span-7 space-y-3">
              <div>
                <div className="font-semibold text-[#7A7068] uppercase text-[11px] mb-1">
                  Complaint Title &amp; Category
                </div>
                {editingDraft ? (
                  <select
                    aria-label="Category override"
                    value={draftCategoryId}
                    onChange={(e) => setDraftCategoryId(e.target.value)}
                    className="w-full h-9 rounded-lg border border-[#E5D6C6] bg-[#FBF4EC] px-3 text-xs text-[#15110E]"
                  >
                    {categories.map((c) => (
                      <option key={c.category_id} value={c.category_id}>
                        {c.category_id}: {c.category} — {c.subcategory}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="p-3 rounded-xl bg-[#FBF4EC] border border-[#E9DDD0] font-semibold text-sm text-[#15110E]">
                    {predictedCat
                      ? `${predictedCat.category} — ${predictedCat.subcategory}`
                      : "Pending Category Classification"}
                  </div>
                )}
              </div>

              <div>
                <div className="font-semibold text-[#7A7068] uppercase text-[11px] mb-1">
                  Full Complaint Description
                </div>
                {editingDraft ? (
                  <textarea
                    rows={5}
                    value={draftDescription}
                    onChange={(e) => setDraftDescription(e.target.value)}
                    className="w-full rounded-xl border border-[#E5D6C6] bg-[#FBF4EC] p-3 text-xs text-[#15110E]"
                  />
                ) : (
                  <div className="p-3.5 rounded-xl bg-[#FBF4EC] border border-[#E9DDD0] text-[#2B2420] leading-relaxed whitespace-pre-wrap">
                    {draftDescription}
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="font-semibold text-[#7A7068] uppercase text-[11px] mb-1">
                    Taluka
                  </div>
                  {editingDraft ? (
                    <select
                      aria-label="Taluka"
                      value={draftTaluka}
                      onChange={(e) => setDraftTaluka(e.target.value)}
                      className="w-full h-9 rounded-lg border border-[#E5D6C6] bg-[#FBF4EC] px-3"
                    >
                      <option value="">Select Taluka</option>
                      {talukas.map((tk) => (
                        <option key={tk} value={tk}>
                          {tk}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="p-2.5 rounded-lg bg-[#FBF4EC] border border-[#E9DDD0] font-medium">
                      {draftTaluka || "Not specified"}
                    </div>
                  )}
                </div>
                <div>
                  <div className="font-semibold text-[#7A7068] uppercase text-[11px] mb-1">
                    Ward / Locality
                  </div>
                  {editingDraft ? (
                    <input
                      type="text"
                      value={draftLocality}
                      onChange={(e) => setDraftLocality(e.target.value)}
                      className="w-full h-9 rounded-lg border border-[#E5D6C6] bg-[#FBF4EC] px-3"
                    />
                  ) : (
                    <div className="p-2.5 rounded-lg bg-[#FBF4EC] border border-[#E9DDD0] font-medium">
                      {draftLocality || "Not specified"}
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 space-y-3">
              <div className="p-4 rounded-xl bg-[#FBF4EC] border border-[#E9DDD0] space-y-2.5">
                <div className="font-bold text-sm text-[#15110E]">
                  SamadhanSetu ML Classification
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#7A7068]">Suggested Department</span>
                  <span className="font-semibold text-[#15110E]">
                    {predictedDept
                      ? `${predictedDept.department_id} • ${predictedDept.department_name}`
                      : predictedCat?.responsible_department || "General"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#7A7068]">Confidence Score</span>
                  <span className="font-bold text-[#D9561F]">
                    {sessionState.triage
                      ? `${Math.round(sessionState.triage.confidence * 100)}%`
                      : "N/A"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#7A7068]">Duration / Severity</span>
                  <span className="font-semibold text-[#15110E]">
                    {sessionState.slots.duration || "Not specified"} •{" "}
                    {sessionState.slots.severity || sessionState.triage?.priority || "MEDIUM"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-[#7A7068]">Language</span>
                  <span className="font-semibold uppercase">{language}</span>
                </div>
                {(sessionState.triage && (sessionState.triage.confidence < 0.65 || sessionState.triage.category.sensitive)) && (
                  <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>Flagged for Human Officer Verification</span>
                  </div>
                )}
                {sessionState.triage?.policyRationale && (
                  <div className="text-[11px] text-[#4A423B] pt-1 border-t border-[#E9DDD0]">
                    {sessionState.triage.policyRationale}
                  </div>
                )}
                {sessionState.missingFields.length > 0 && (
                  <div className="text-[11px] text-amber-800 pt-1">
                    Optional / Missing details: {sessionState.missingFields.join(", ")}
                  </div>
                )}
              </div>

              <button
                type="button"
                disabled={submitting || !draftDescription.trim() || !isAuthenticated}
                onClick={() => void handleConfirmSubmit()}
                className="w-full py-3 rounded-[10px] bg-[#D9561F] hover:bg-[#C24A18] text-white text-sm font-semibold shadow-sm disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {submitting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                {submitting ? "Submitting Grievance..." : "Confirm and Submit Grievance"}
              </button>

              {/* Optional Consent & Non-Blocking Citizen Feedback */}
              <div className="p-3.5 rounded-xl bg-[#FBF4EC] border border-[#E9DDD0] space-y-2.5 text-[11px]">
                <label className="flex items-start gap-2 cursor-pointer text-[#2B2420]">
                  <input
                    type="checkbox"
                    checked={learningConsent}
                    onChange={(e) => {
                      const next = e.target.checked;
                      setLearningConsent(next);
                      if (!next && sessionState) {
                        void fetch(
                          `/api/interviewer/learning?sessionId=${encodeURIComponent(sessionState.sessionId)}`,
                          { method: "DELETE" }
                        ).catch(() => undefined);
                        setFeedbackSent(false);
                      }
                    }}
                    className="mt-0.5 rounded border-[#E5D6C6]"
                  />
                  <span>
                    <strong>Optional:</strong> Allow anonymized conversation text (no names, phone numbers, audio, or photos) to help improve Samadhan Setu AI.
                  </span>
                </label>

                <div className="space-y-1.5 pt-1 border-t border-[#E9DDD0]">
                  <div className="font-semibold text-[#7A7068]">
                    Optional Interview Feedback {feedbackSent ? "(Saved)" : ""}
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {[
                      "Helpful",
                      "Question was repeated",
                      "AI misunderstood me",
                      "Wrong category",
                      "Wrong language",
                    ].map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={async () => {
                          setFeedbackRating(opt);
                          if (learningConsent && sessionState) {
                            await fetch("/api/interviewer/learning", {
                              method: "POST",
                              headers: { "Content-Type": "application/json" },
                              body: JSON.stringify({
                                sessionId: sessionState.sessionId,
                                consentGranted: true,
                                citizenRating: opt,
                                source: "citizen_feedback",
                              }),
                            }).catch(() => undefined);
                            setFeedbackSent(true);
                          }
                        }}
                        className={`px-2 py-1 rounded-md border text-[10px] font-semibold transition ${
                          feedbackRating === opt
                            ? "bg-[#D9561F] text-white border-[#D9561F]"
                            : "bg-white text-[#4A423B] border-[#E5D6C6] hover:bg-[#F7ECDF]"
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        /* ACTIVE 2D INTERVIEW STAGE */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch min-w-0 w-full">
          {/* CENTER 2D CHARACTER + CURRENT QUESTION */}
          <div className="lg:col-span-7 min-w-0 w-full bg-[#FFFDFB] rounded-2xl border border-[#E9DDD0] p-3.5 sm:p-4 flex flex-col justify-between gap-3 shadow-sm overflow-hidden">
            <div className="relative h-[320px] sm:h-[380px] rounded-xl bg-gradient-to-b from-[#FDF8F3] to-[#F7ECDF] border border-[#E9DDD0] overflow-hidden">
              {avatarValid && avatarUrl ? (
                <InterviewerAvatarDisplay
                  avatarUrl={avatarUrl}
                  avatarValid={avatarValid}
                  avatarError={avatarError}
                  avatarState={avatarState}
                  loading={avatarConfigLoading}
                  onImageLoaded={() => setAvatarImageLoaded(true)}
                  onImageError={() => {
                    setAvatarValid(false);
                    setAvatarImageLoaded(false);
                    setAvatarUrl(null);
                    setAvatarError(null);
                  }}
                />
              ) : (
                <Avatar2DCanvas controller={controllerRef.current} />
              )}
              <div className="absolute top-3 left-3 right-3 flex flex-wrap items-center gap-2">
                <span
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
                    audioStatus === "SPEAKING" || avatarState === "SPEAKING"
                      ? "bg-[#FCEEE5] text-[#C24A18] border-[#E8D7C3]"
                      : audioStatus === "LISTENING" || avatarState === "LISTENING"
                        ? "bg-[#E3EFE6] text-[#2F6B4F] border-emerald-200"
                        : audioStatus === "PREPARING" || audioStatus === "PROCESSING" || avatarState === "THINKING"
                          ? "bg-amber-50 text-amber-800 border-amber-200"
                          : audioStatus === "AUDIO_ERROR"
                            ? "bg-rose-50 text-rose-800 border-rose-200"
                            : "bg-white/90 text-[#4A423B] border-[#E9DDD0]"
                  }`}
                >
                  {audioStatus === "PREPARING"
                    ? "Preparing AI voice..."
                    : audioStatus === "SPEAKING" || avatarState === "SPEAKING"
                      ? "AI is speaking..."
                      : audioStatus === "LISTENING" || avatarState === "LISTENING"
                        ? "Listening to your answer..."
                        : audioStatus === "PROCESSING" || avatarState === "THINKING"
                          ? "Processing your answer..."
                          : audioStatus === "AUDIO_ERROR"
                            ? "Audio unavailable"
                            : avatarState === "UNDERSTANDING"
                              ? "Understood..."
                              : "Ready"}
                </span>
                {audioStatus === "AUDIO_ERROR" && (
                  <button
                    type="button"
                    onClick={() => {
                      speechRef.current?.unlockAudio();
                      setAudioUnlocked(true);
                      void speakPrompt(sessionState.currentPrompt, language, "IDLE", {
                        force: true,
                        autoListenAfter: true,
                      });
                    }}
                    className="px-2.5 py-1 rounded-full bg-[#C65325] text-white text-[11px] font-semibold shadow-sm hover:bg-[#AE451C] cursor-pointer"
                  >
                    Audio unavailable. Tap to retry
                  </button>
                )}
              </div>
              {micStatus === "LISTENING" && (
                <div className="absolute bottom-3 left-3 right-3 h-2 rounded-full bg-white/80 overflow-hidden border border-[#E9DDD0]">
                  <div
                    className="h-full bg-[#2F6B4F] transition-all duration-75"
                    style={{ width: `${Math.max(8, Math.round(vadLevel * 100))}%` }}
                  />
                </div>
              )}
            </div>

            <div className="p-3.5 rounded-xl bg-[#FBF4EC] border border-[#E9DDD0] text-center sm:text-left min-w-0">
              <div className="text-[11px] font-semibold uppercase text-[#C24A18] mb-1">
                Interviewer Question
              </div>
              <p className="text-sm font-medium text-[#15110E] leading-relaxed break-words">
                {sessionState.currentPrompt}
              </p>
              {interimTranscript && (
                <div className="mt-2 text-xs text-[#2F6B4F] italic break-words">
                  Hearing: &ldquo;{interimTranscript}&rdquo;
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: LIVE TRANSCRIPT & CONTROLS */}
          <div className="lg:col-span-5 min-w-0 w-full bg-[#FFFDFB] rounded-2xl border border-[#E9DDD0] p-3.5 sm:p-4 flex flex-col justify-between gap-3 shadow-sm overflow-hidden">
            <div className="space-y-2 flex-1 flex flex-col min-h-0">
              <div className="flex items-center justify-between border-b border-[#E9DDD0] pb-2">
                <span className="text-xs font-bold text-[#15110E]">
                  Live Interview Transcript
                </span>
                <button
                  type="button"
                  onClick={() => setReviewMode(true)}
                  className="text-xs font-semibold text-[#D9561F] hover:underline"
                >
                  Review Draft →
                </button>
              </div>
              <div
                ref={transcriptRef}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
                  setIsUserScrolledUp(!nearBottom);
                }}
                className="flex-1 max-h-[290px] overflow-y-auto space-y-2 pr-1 text-xs relative"
              >
                {sessionState.messages.map((m) => (
                  <div
                    key={m.id}
                    className={`p-2.5 rounded-xl border ${
                      m.role === "assistant"
                        ? "bg-[#FBF4EC] border-[#E9DDD0] text-[#15110E]"
                        : "bg-[#E3EFE6]/60 border-emerald-200 text-[#15110E] ml-4"
                    }`}
                  >
                    <div className="text-[10px] font-semibold text-[#7A7068] mb-0.5">
                      {m.role === "assistant" ? "SamadhanSetu AI" : "Citizen"}
                    </div>
                    <div>{m.text}</div>
                  </div>
                ))}
              </div>
              {isUserScrolledUp && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => {
                      setIsUserScrolledUp(false);
                      transcriptRef.current?.scrollTo({
                        top: transcriptRef.current.scrollHeight,
                        behavior: "smooth",
                      });
                    }}
                    className="px-3 py-1 rounded-full bg-[#FBF4EC] border border-[#E5D6C6] text-[11px] font-semibold text-[#C24A18] hover:bg-[#FCEEE5] shadow-2xs"
                  >
                    Jump to latest ↓
                  </button>
                </div>
              )}
            </div>

            {micMessage && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900">
                {micMessage}
              </div>
            )}
            {sessionState.status === "EXPIRED" && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
                <span>This interview session expired due to inactivity. Please start a fresh interview.</span>
                <button
                  type="button"
                  disabled={busyTurn}
                  onClick={() => void handleStartNewInterview()}
                  className="px-2.5 py-1 rounded-md bg-amber-700 text-white font-semibold hover:bg-amber-800"
                >
                  Start New Interview
                </button>
              </div>
            )}
            {connectionError && (
              <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-800 flex flex-wrap items-center justify-between gap-2">
                <span>{connectionError}</span>
                {lastFailedTurn && (
                  <button
                    type="button"
                    disabled={busyTurn}
                    onClick={() => void submitTurn(lastFailedTurn.text, lastFailedTurn.skip)}
                    className="px-2.5 py-1 rounded-md bg-rose-700 text-white font-semibold hover:bg-rose-800 disabled:opacity-50"
                  >
                    Retry
                  </button>
                )}
              </div>
            )}

            {/* BOTTOM CONTROLS */}
            <div className="space-y-2.5 pt-2 border-t border-[#E9DDD0] min-w-0 w-full">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void submitTurn(textInput, false);
                }}
                onKeyDown={(e) => guardFormKeyDown(e, busyTurn)}
                className="flex flex-col sm:flex-row gap-2 min-w-0 w-full"
              >
                <div className="flex items-center gap-2 flex-1 min-w-0 w-full">
                  <button
                    type="button"
                    disabled={busyTurn}
                    onClick={() => void handleToggleMic()}
                    title="Speak using microphone (no camera)"
                    className={`h-10 w-10 rounded-[10px] flex items-center justify-center shrink-0 border transition cursor-pointer ${
                      micStatus === "LISTENING"
                        ? "bg-[#2F6B4F] text-white border-[#2F6B4F] animate-pulse"
                        : "bg-[#FCEEE5] text-[#D9561F] border-[#E8D7C3] hover:bg-[#F7E3D3]"
                    }`}
                  >
                    {micStatus === "LISTENING" ? (
                      <MicOff className="w-4 h-4" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                  </button>
                  <input
                    ref={answerInputRef}
                    type="text"
                    value={textInput}
                    onChange={(e) => setTextInput(e.target.value)}
                    placeholder="Type your answer or use the mic..."
                    className="scroll-mt-24 flex-1 min-w-0 w-full h-10 rounded-[10px] border border-[#E5D6C6] bg-[#FBF4EC] px-3 text-xs text-[#15110E]"
                  />
                </div>
                <button
                  type="submit"
                  disabled={busyTurn || !textInput.trim()}
                  className="w-full sm:w-auto h-10 px-4 rounded-[10px] bg-[#D9561F] hover:bg-[#C24A18] text-white text-xs font-semibold disabled:opacity-40 inline-flex items-center justify-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Submit Answer</span>
                </button>
              </form>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] min-w-0 w-full">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={busyTurn}
                    onClick={() => {
                      speechRef.current?.unlockAudio();
                      setAudioUnlocked(true);
                      void speakPrompt(sessionState.currentPrompt, language, "IDLE", {
                        force: true,
                        autoListenAfter: true,
                      });
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-[#E5D6C6] bg-white text-[#4A423B] hover:bg-[#F7ECDF] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Repeat
                  </button>
                  <button
                    type="button"
                    disabled={busyTurn}
                    onClick={() => void submitTurn("", true)}
                    className="px-2.5 py-1.5 rounded-lg border border-[#E5D6C6] bg-white text-[#4A423B] hover:bg-[#F7ECDF] inline-flex items-center gap-1"
                  >
                    <SkipForward className="w-3 h-3" />
                    Skip
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const next = !muted;
                      setMuted(next);
                      speechRef.current?.setMuted(next);
                    }}
                    className="px-2.5 py-1.5 rounded-lg border border-[#E5D6C6] bg-white text-[#4A423B] hover:bg-[#F7ECDF] inline-flex items-center gap-1"
                  >
                    {muted ? (
                      <VolumeX className="w-3 h-3" />
                    ) : (
                      <Volume2 className="w-3 h-3" />
                    )}
                    {muted ? "Unmute" : "Mute"}
                  </button>
                  <input
                    id="interviewer-evidence-upload"
                    ref={fileInputRef}
                    type="file"
                    accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/jpg,image/png,application/pdf"
                    multiple
                    className="sr-only"
                    onChange={(e) => void handleUploadEvidenceFiles(e.target.files)}
                  />
                  <label
                    htmlFor="interviewer-evidence-upload"
                    className={`px-2.5 py-1.5 rounded-lg border border-[#E5D6C6] bg-white text-[#15110E] hover:bg-[#F7ECDF] inline-flex items-center gap-1 cursor-pointer ${
                      uploadingEvidence ? "opacity-60 pointer-events-none" : ""
                    }`}
                  >
                    <ImagePlus className="w-3 h-3 text-[#D9561F]" />
                    {uploadingEvidence ? "Uploading..." : `Evidence (${evidenceItems.length})`}
                  </label>
                </div>

                <button
                  type="button"
                  onClick={() => setReviewMode(true)}
                  className="px-2.5 py-1.5 rounded-lg bg-[#15110E] text-white font-semibold"
                >
                  End &amp; Review
                </button>
              </div>

              {evidenceError && (
                <div className="p-2 rounded-lg bg-rose-50 border border-rose-200 text-[11px] text-rose-800">
                  {evidenceError}
                </div>
              )}

              {evidenceItems.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {evidenceItems.map((ev) => (
                    <div
                      key={ev.evidenceId}
                      className="relative group rounded-lg border border-[#E9DDD0] overflow-hidden w-14 h-14 bg-[#FBF4EC]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={ev.previewUrl}
                        alt={ev.originalName}
                        className="w-full h-full object-cover"
                      />
                      <button
                        type="button"
                        aria-label={`Remove ${ev.originalName}`}
                        onClick={() => void handleRemoveEvidence(ev.evidenceId)}
                        className="absolute top-0.5 right-0.5 p-0.5 rounded bg-black/70 text-white opacity-90 hover:bg-rose-700"
                      >
                        <Trash2 className="w-2.5 h-2.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
