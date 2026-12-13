"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  FileText,
  Mic,
  MicOff,
  Search,
  ShieldAlert,
  Sparkles,
  Upload,
  AlertTriangle,
  ArrowRight,
  Building2,
  Clock,
  MapPin,
} from "lucide-react";
import { UI_COPY, type LangCode } from "@/lib/i18n";
import { PolicyFlagBadge, PriorityBadge, StatusBadge } from "@/components/Badges";
import type {
  AttachmentRecord,
  AuditEventRecord,
  CategoryRecord,
  GrievanceRecord,
  IncidentRecord,
  InfoRequestRecord,
  MockNotificationRecord,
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

export default function CitizenPortalPage() {
  const [lang, setLang] = useState<LangCode>("en");
  const [activeTab, setActiveTab] = useState<"submit" | "track">("submit");
  const [talukas, setTalukas] = useState<string[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);

  // Form state
  const [complaintText, setComplaintText] = useState("");
  const [taluka, setTaluka] = useState("");
  const [locality, setLocality] = useState("");
  const [citizenName, setCitizenName] = useState("");
  const [citizenContact, setCitizenContact] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [overrideCategoryId, setOverrideCategoryId] = useState("");

  // Voice input state
  const [listening, setListening] = useState(false);
  const [voiceSupported, setVoiceSupported] = useState(true);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  // Review & Confirm state
  const [preview, setPreview] = useState<TriagePreviewResult | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submittedReceipt, setSubmittedReceipt] = useState<{
    grievanceId: string;
    status: string;
    incidentId: string | null;
  } | null>(null);

  // Track state
  const [trackId, setTrackId] = useState("");
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [trackedCase, setTrackedCase] = useState<{
    grievance: GrievanceRecord;
    attachments: AttachmentRecord[];
    auditEvents: AuditEventRecord[];
    infoRequests: InfoRequestRecord[];
    notifications?: MockNotificationRecord[];
    incident: IncidentRecord | null;
  } | null>(null);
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

  const t = UI_COPY[lang];

  useEffect(() => {
    fetch("/api/meta")
      .then((r) => r.json())
      .then((data) => {
        setTalukas(data.talukas ?? []);
        setCategories(data.categories ?? []);
      })
      .catch(() => { });

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    if (!w.SpeechRecognition && !w.webkitSpeechRecognition) {
      setVoiceSupported(false);
    }
  }, []);

  async function loadMyHistory(targetPage = 1) {
    setLoadingHistory(true);
    try {
      const res = await fetch(`/api/grievances/my?page=${targetPage}&pageSize=5`);
      if (res.ok) {
        setMyHistory(await res.json());
      }
    } finally {
      setLoadingHistory(false);
    }
  }

  useEffect(() => {
    if (activeTab === "track") {
      loadMyHistory(1);
    }
  }, [activeTab]);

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
    setSubmitError(null);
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
        if (!taluka && data.taluka) setTaluka(data.taluka);
        if (!locality && data.locality) setLocality(data.locality);
      }
    } catch {
      setSubmitError("Network error while analyzing complaint.");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleConfirmSubmit() {
    setSubmitError(null);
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
        });
        setPreview(null);
        setComplaintText("");
        setFiles([]);
        setOverrideCategoryId("");
      }
    } catch {
      setSubmitError("Network error while submitting grievance.");
    } finally {
      setSubmitting(false);
    }
  }

  async function lookupCase(idToLookup: string) {
    const cleanId = idToLookup.trim().toUpperCase();
    if (!cleanId) return;
    setTrackId(cleanId);
    setTrackError(null);
    setTracking(true);
    try {
      const res = await fetch(`/api/grievances/${encodeURIComponent(cleanId)}`);
      const data = await res.json();
      if (!res.ok) {
        setTrackedCase(null);
        setTrackError(data.error ?? "Grievance not found.");
      } else {
        setTrackedCase(data);
      }
    } catch {
      setTrackError("Network error while fetching case.");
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
      await lookupCase(trackedCase.grievance.grievance_id);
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
          "x-samadhan-session": JSON.stringify({ role: "CITIZEN", actorName: "Citizen" }),
        },
        body: JSON.stringify({ action, note: disputeReason.trim() }),
      }
    );
    const data = await res.json();
    if (res.ok) {
      setDisputeReason("");
      setDisputeMsg(
        action === "CITIZEN_DISPUTE"
          ? "Decision disputed and escalated for Category Grievance Officer review."
          : "Reopening requested and escalated for Category Grievance Officer review."
      );
      await lookupCase(trackedCase.grievance.grievance_id);
    } else {
      setDisputeMsg(data.error ?? "Unable to submit request.");
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f9f6]">
      {/* Forest-Green Navigation Header */}
      <header className="bg-[#143d2b] text-white shadow-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-[#236145] border border-[#a3d1ba]/40 flex items-center justify-center font-bold text-lg text-[#e8f5ee]">
              S
            </div>
            <div>
              <div className="font-bold text-lg tracking-tight leading-tight">{t.brand}</div>
              <div className="text-xs text-[#cde4d8]">{t.tagline}</div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="inline-flex rounded-lg bg-[#0d2b1d] p-1 border border-[#236145]">
              {(["en", "hi", "mr"] as LangCode[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`px-2.5 py-1 rounded-md text-xs font-semibold transition ${lang === code
                      ? "bg-[#e8f5ee] text-[#143d2b]"
                      : "text-[#cde4d8] hover:text-white"
                    }`}
                >
                  {code === "en" ? "English" : code === "hi" ? "हिन्दी" : "मराठी"}
                </button>
              ))}
            </div>

            <Link
              href="/staff"
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#236145] hover:bg-[#2d7856] text-xs font-semibold text-white border border-[#a3d1ba]/30 transition"
            >
              {t.staffCta}
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Demo Notice Banner */}
      <div className="bg-[#e8f5ee] border-b border-[#cde4d8] text-[#143d2b] text-xs py-2 px-4 text-center font-medium">
        {t.demoBanner}
      </div>

      {/* Hero + Mode Tabs */}
      <section className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-8 pb-4">
        <div className="bg-white rounded-2xl border border-[#cde4d8] p-6 sm:p-8 shadow-sm">
          <div className="max-w-3xl">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#e8f5ee] text-[#143d2b] text-xs font-semibold border border-[#cde4d8] mb-3">
              <Sparkles className="w-3.5 h-3.5" />
              Nanded District • 30 Categories • 20 Departments
            </span>
            <h1 className="text-2xl sm:text-3xl font-bold text-[#102a1e] tracking-tight">
              {t.heroTitle}
            </h1>
            <p className="mt-2 text-sm sm:text-base text-[#2f4f3f] leading-relaxed">
              {t.heroSubtitle}
            </p>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => setActiveTab("submit")}
              className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition flex items-center gap-2 ${activeTab === "submit"
                  ? "bg-[#143d2b] text-white shadow-sm"
                  : "bg-[#e8f5ee] text-[#143d2b] hover:bg-[#d8eee2] border border-[#cde4d8]"
                }`}
            >
              <FileText className="w-4 h-4" />
              {t.submitCta}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("track")}
              className={`px-4 py-2.5 rounded-xl text-sm font-semibold transition flex items-center gap-2 ${activeTab === "track"
                  ? "bg-[#143d2b] text-white shadow-sm"
                  : "bg-[#e8f5ee] text-[#143d2b] hover:bg-[#d8eee2] border border-[#cde4d8]"
                }`}
            >
              <Search className="w-4 h-4" />
              {t.trackCta}
            </button>
          </div>
        </div>
      </section>

      {/* Main Content */}
      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 pb-14 flex-1">
        {activeTab === "submit" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div className="lg:col-span-8">
              {submittedReceipt ? (
                <div className="bg-[#e8f5ee] border border-[#a3d1ba] rounded-2xl p-6 sm:p-8 shadow-sm">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-7 h-7 text-[#143d2b] shrink-0 mt-0.5" />
                    <div>
                      <h2 className="text-xl font-bold text-[#102a1e]">
                        {t.receiptTitle}
                      </h2>
                      <p className="text-sm text-[#2f4f3f] mt-1">
                        {t.receiptSubtitle}
                      </p>
                      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="bg-white rounded-xl p-3 border border-[#cde4d8]">
                          <div className="text-xs text-[#527061]">{t.grievanceIdLabel}</div>
                          <div className="text-base font-bold text-[#143d2b]">
                            {submittedReceipt.grievanceId}
                          </div>
                        </div>
                        <div className="bg-white rounded-xl p-3 border border-[#cde4d8]">
                          <div className="text-xs text-[#527061]">{t.statusLabel}</div>
                          <div className="mt-0.5">
                            <StatusBadge status={submittedReceipt.status} />
                          </div>
                        </div>
                        <div className="bg-white rounded-xl p-3 border border-[#cde4d8]">
                          <div className="text-xs text-[#527061]">{t.incidentGroupLabel}</div>
                          <div className="text-sm font-semibold text-[#102a1e]">
                            {submittedReceipt.incidentId ?? "Standalone"}
                          </div>
                        </div>
                      </div>
                      <div className="mt-5 flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            const id = submittedReceipt.grievanceId;
                            setSubmittedReceipt(null);
                            setActiveTab("track");
                            lookupCase(id);
                          }}
                          className="px-4 py-2 rounded-xl bg-[#143d2b] text-white text-sm font-semibold hover:bg-[#1b4d36]"
                        >
                          {t.trackBtn}: {submittedReceipt.grievanceId}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubmittedReceipt(null)}
                          className="px-4 py-2 rounded-xl bg-white border border-[#cde4d8] text-[#143d2b] text-sm font-semibold"
                        >
                          {t.submitAnotherBtn}
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              ) : !preview ? (
                <form
                  onSubmit={handleAnalyze}
                  className="bg-white rounded-2xl border border-[#cde4d8] p-6 shadow-sm space-y-5"
                >
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <label className="block text-sm font-semibold text-[#102a1e]">
                        {t.complaintLabel}
                      </label>
                      {voiceSupported ? (
                        <button
                          type="button"
                          onClick={toggleVoice}
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold border transition ${listening
                              ? "bg-red-50 text-red-800 border-red-300 animate-pulse"
                              : "bg-[#e8f5ee] text-[#143d2b] border-[#cde4d8] hover:bg-[#d8eee2]"
                            }`}
                        >
                          {listening ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                          {listening ? t.voiceStop : t.voiceStart}
                        </button>
                      ) : (
                        <span className="text-xs text-[#527061]">{t.voiceUnsupported}</span>
                      )}
                    </div>
                      {voiceNotice && (
                        <div className="mb-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-1.5 text-xs text-amber-900">
                          {voiceNotice}
                        </div>
                      )}
                      <textarea
                        required
                        rows={4}
                        value={complaintText}
                        onChange={(e) => setComplaintText(e.target.value)}
                        placeholder={t.complaintPlaceholder}
                        className="w-full rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-3.5 py-2.5 text-sm text-[#102a1e] focus:outline-none focus:ring-2 focus:ring-[#1b4d36]"
                      />
                      <div className="mt-2 flex flex-wrap gap-2 text-xs">
                        <span className="text-[#527061]">Synthetic samples:</span>
                        <button
                          type="button"
                          onClick={() => {
                            setLang("en");
                            setComplaintText(
                              "Water pipeline is leaking continuously near Mukhed Town main road and wasting water."
                            );
                            setTaluka("Mukhed");
                            setLocality("Mukhed Town");
                          }}
                          className="px-2 py-0.5 rounded bg-[#e8f5ee] text-[#143d2b] hover:underline"
                        >
                          Pipeline Leak (EN)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLang("mr");
                            setComplaintText(
                              "रस्त्यावर मोठा खड्डा पडला आहे, नांदेड वजिराबाद परिसरात अपघात होण्याचा धोका आहे."
                            );
                            setTaluka("Nanded");
                            setLocality("Vazirabad");
                          }}
                          className="px-2 py-0.5 rounded bg-[#e8f5ee] text-[#143d2b] hover:underline"
                        >
                          रस्ता खड्डा (MR)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLang("hi");
                            setComplaintText(
                              "किनवट में बिजली का तार खुला लटक रहा है, तुरंत जांच की आवश्यकता है।"
                            );
                            setTaluka("Kinwat");
                            setLocality("Kinwat Town");
                          }}
                          className="px-2 py-0.5 rounded bg-rose-50 text-rose-900 border border-rose-200 hover:underline"
                        >
                          Sensitive Hazard (HI)
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setLang("hi");
                            setComplaintText("यहाँ नाली जाम है और पानी भर रहा है।");
                            setTaluka("");
                            setLocality("");
                          }}
                          className="px-2 py-0.5 rounded bg-amber-50 text-amber-900 border border-amber-200 hover:underline"
                        >
                          Missing Location (HI)
                        </button>
                      </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-sm font-semibold text-[#102a1e] mb-1">
                        {t.talukaLabel}
                      </label>
                      <select
                        value={taluka}
                        onChange={(e) => setTaluka(e.target.value)}
                        className="w-full rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-3 py-2 text-sm text-[#102a1e]"
                      >
                        <option value="">Auto-detect or select taluka...</option>
                        {talukas.map((tk) => (
                          <option key={tk} value={tk}>
                            {tk}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-sm font-semibold text-[#102a1e] mb-1">
                        {t.localityLabel}
                      </label>
                      <input
                        type="text"
                        value={locality}
                        onChange={(e) => setLocality(e.target.value)}
                        placeholder={t.localityPlaceholder}
                        className="w-full rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-3 py-2 text-sm text-[#102a1e]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#2f4f3f] mb-1">
                        {t.nameLabel}
                      </label>
                      <input
                        type="text"
                        value={citizenName}
                        onChange={(e) => setCitizenName(e.target.value)}
                        className="w-full rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-3 py-2 text-sm text-[#102a1e]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#2f4f3f] mb-1">
                        {t.contactLabel}
                      </label>
                      <input
                        type="text"
                        value={citizenContact}
                        onChange={(e) => setCitizenContact(e.target.value)}
                        className="w-full rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-3 py-2 text-sm text-[#102a1e]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-sm font-semibold text-[#102a1e] mb-1.5">
                      {t.attachLabel}
                    </label>
                    <label className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#a3d1ba] bg-[#f4f9f6] px-4 py-4 text-xs text-[#2f4f3f] cursor-pointer hover:bg-[#e8f5ee] transition">
                      <Upload className="w-4 h-4 text-[#143d2b]" />
                      <span>
                        {files.length > 0
                          ? `${files.length} file(s) selected: ${files.map((f) => f.name).join(", ")}`
                          : "Click to select photo (JPG/PNG) or PDF evidence"}
                      </span>
                      <input
                        type="file"
                        multiple
                        accept="image/*,application/pdf"
                        className="hidden"
                        onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
                      />
                    </label>
                  </div>

                  {submitError && (
                    <div className="rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-2.5">
                      {submitError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={analyzing}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-sm font-semibold shadow-sm disabled:opacity-60 transition"
                  >
                    {analyzing ? "Analyzing with SamadhanSetu AI..." : t.analyzeBtn}
                  </button>
                </form>
              ) : (
                /* Step 2: Review & Confirm Structured Complaint */
                <div className="bg-[#e8f5ee] rounded-2xl border border-[#a3d1ba] p-6 shadow-sm space-y-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="text-lg font-bold text-[#102a1e]">{t.reviewTitle}</h2>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-white text-[#143d2b] border border-[#cde4d8]">
                      AI Confidence: {Math.round(preview.confidence * 100)}%
                    </span>
                  </div>

                  {preview.suspectedSpam && (
                    <div className="bg-rose-50 border border-rose-300 rounded-xl p-3.5 text-sm text-rose-900 flex items-start gap-2.5">
                      <AlertTriangle className="w-5 h-5 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-semibold">Flagged for Officer Verification</div>
                        <div className="text-xs mt-0.5">{preview.spamReason}</div>
                      </div>
                    </div>
                  )}

                  {preview.followUpQuestions.length > 0 && (
                    <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 text-sm text-amber-950 space-y-2">
                      <div className="font-semibold flex items-center gap-1.5">
                        <AlertTriangle className="w-4 h-4" />
                        {t.missingInfoTitle}
                      </div>
                      <ul className="list-disc pl-5 text-xs space-y-1">
                        {preview.followUpQuestions.map((q, i) => (
                          <li key={i}>{q}</li>
                        ))}
                      </ul>
                      <p className="text-xs">{t.missingInfoHint}</p>
                    </div>
                  )}

                  <div className="bg-white rounded-xl border border-[#cde4d8] p-4 space-y-3">
                    <div className="text-xs font-semibold uppercase tracking-wide text-[#527061]">
                      {t.aiSummaryHeading}
                    </div>
                    <p className="text-sm text-[#102a1e] font-medium">{preview.aiSummary}</p>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                      <div>
                        <div className="text-xs text-[#527061]">{t.categoryLabel}</div>
                        <select
                          value={overrideCategoryId || preview.category.category_id}
                          onChange={async (e) => {
                            const nextCat = e.target.value;
                            setOverrideCategoryId(nextCat);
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
                            if (res.ok) setPreview(await res.json());
                          }}
                          className="mt-1 w-full rounded-lg border border-[#cde4d8] bg-[#f4f9f6] px-2.5 py-1.5 text-xs font-semibold text-[#102a1e]"
                        >
                          {categories.map((c) => (
                            <option key={c.category_id} value={c.category_id}>
                              {c.category_id}: {c.category} — {c.subcategory}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <div className="text-xs text-[#527061]">Responsible Department</div>
                        <div className="mt-1 text-sm font-semibold text-[#143d2b]">
                          {preview.department.department_id} • {preview.department.department_name}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[#527061]">Priority & SLA</div>
                        <div className="mt-1 flex items-center gap-2">
                          <PriorityBadge priority={preview.priority} />
                          <span className="text-xs font-medium text-[#2f4f3f]">
                            {preview.category.sla_days} day(s) SLA
                          </span>
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[#527061]">Location</div>
                        <div className="mt-1 text-sm font-medium text-[#102a1e]">
                          {preview.locality || "Unspecified"}, {preview.taluka || "Unspecified"}
                        </div>
                      </div>
                    </div>

                    <div className="pt-2 flex flex-wrap gap-1.5">
                      {preview.policyFlags.map((f) => (
                        <PolicyFlagBadge key={f} flag={f} />
                      ))}
                    </div>

                    <div className="text-xs text-[#527061] border-t border-[#e8f5ee] pt-2">
                      <strong>Policy Note:</strong> {preview.policyRationale}
                    </div>
                  </div>

                  {preview.similarCases.length > 0 && (
                    <div className="bg-white rounded-xl border border-[#cde4d8] p-4">
                  <div className="text-xs font-semibold text-[#143d2b] mb-2">
                    Related Cases & Incident Clustering ({preview.matchedIncident ? preview.matchedIncident.incident_id : "Potential Cluster"})
                  </div>
                  <div className="space-y-2">
                    {preview.similarCases.slice(0, 3).map((sc) => (
                      <div
                        key={sc.grievance_id}
                        className="text-xs bg-[#f4f9f6] rounded-lg p-2.5 border border-[#cde4d8] flex items-center justify-between gap-2"
                      >
                        <div className="truncate">
                          <span className="font-semibold text-[#143d2b]">{sc.grievance_id}</span>:{" "}
                          {sc.complaint_text}
                        </div>
                        <StatusBadge status={sc.status} />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {submitError && (
                <div className="rounded-xl bg-red-50 border border-red-200 text-red-800 text-sm px-4 py-2.5">
                  {submitError}
                </div>
              )}

              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmSubmit}
                  className="px-6 py-2.5 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-sm font-semibold shadow-sm disabled:opacity-60"
                >
                  {submitting ? "Submitting..." : t.confirmBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  className="px-4 py-2.5 rounded-xl bg-white border border-[#cde4d8] text-[#143d2b] text-sm font-semibold"
                >
                  {t.backEditBtn}
                </button>
              </div>
            </div>
              )}
          </div>

            {/* Citizen Guidance Sidebar */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm">
            <h3 className="font-bold text-sm text-[#143d2b] flex items-center gap-2">
              <ShieldAlert className="w-4 h-4" />
              Citizen Safety & Privacy Guarantees
            </h3>
            <ul className="mt-3 space-y-2.5 text-xs text-[#2f4f3f] leading-relaxed">
              <li>
                • <strong>Mandatory Confirmation:</strong> You always review and confirm the AI-structured category before submission.
              </li>
              <li>
                • <strong>Sensitive Case Protection:</strong> Women safety, child protection, public safety threats, exposed wires, and confidential health cases hide your identity and never auto-close.
              </li>
              <li>
                • <strong>Traceable Cases:</strong> Even if multiple citizens report the same incident, each citizen keeps an individual Grievance ID and status.
              </li>
            </ul>
          </div>
        </aside>
    </div>
  ) : (
    /* Track Existing Case */
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-[#cde4d8] p-6 shadow-sm">
        <h2 className="text-lg font-bold text-[#102a1e] mb-3">{t.trackTitle}</h2>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            lookupCase(trackId);
          }}
          className="flex flex-col sm:flex-row gap-3"
        >
          <input
            type="text"
            value={trackId}
            onChange={(e) => setTrackId(e.target.value)}
            placeholder={t.trackPlaceholder}
            className="flex-1 rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-4 py-2.5 text-sm text-[#102a1e]"
          />
          <button
            type="submit"
            disabled={tracking}
            className="px-6 py-2.5 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-sm font-semibold"
          >
            {tracking ? "Searching..." : t.trackBtn}
          </button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          <span className="text-[#527061]">Try seeded IDs:</span>
          {["GRV-00001", "GRV-00003", "GRV-00007", "GRV-00023"].map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => lookupCase(id)}
              className="px-2.5 py-0.5 rounded-md bg-[#e8f5ee] text-[#143d2b] font-semibold hover:bg-[#cde4d8]"
            >
              {id}
            </button>
          ))}
        </div>
      </div>

      {/* Paginated Citizen History */}
      <div className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[#143d2b]">
            My Submitted Cases ({myHistory?.total ?? 0})
          </h3>
          {loadingHistory && <span className="text-xs text-[#527061]">Loading...</span>}
        </div>
        {!myHistory || myHistory.items.length === 0 ? (
          <p className="text-xs text-[#527061]">
            {loadingHistory
              ? "Loading your submitted grievances..."
              : "No cases submitted under this citizen session yet."}
          </p>
        ) : (
          <>
            <div className="divide-y divide-[#e8f5ee] border border-[#cde4d8] rounded-xl overflow-hidden">
              {myHistory.items.map((item) => (
                <button
                  key={item.grievance_id}
                  type="button"
                  onClick={() => lookupCase(item.grievance_id)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-[#f4f9f6] flex items-center justify-between gap-3 text-xs"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-[#143d2b]">
                      {item.grievance_id} • {item.subcategory}
                    </div>
                    <div className="text-[#2f4f3f] truncate">{item.complaint_text}</div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <StatusBadge status={item.status} />
                  </div>
                </button>
              ))}
            </div>
            {myHistory.totalPages > 1 && (
              <div className="flex items-center justify-between text-xs pt-1">
                <span className="text-[#527061]">
                  Page {myHistory.page} of {myHistory.totalPages}
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={myHistory.page <= 1 || loadingHistory}
                    onClick={() => loadMyHistory(myHistory.page - 1)}
                    className="px-2.5 py-1 rounded border border-[#cde4d8] bg-[#f4f9f6] disabled:opacity-40"
                  >
                    Prev
                  </button>
                  <button
                    type="button"
                    disabled={myHistory.page >= myHistory.totalPages || loadingHistory}
                    onClick={() => loadMyHistory(myHistory.page + 1)}
                    className="px-2.5 py-1 rounded border border-[#cde4d8] bg-[#f4f9f6] disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {trackError && (
        <div className="bg-red-50 border border-red-200 text-red-800 rounded-xl p-4 text-sm">
          {trackError}
        </div>
      )}

      {trackedCase && (
        <div className="bg-[#e8f5ee] rounded-2xl border border-[#a3d1ba] p-6 shadow-sm space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="text-xs font-semibold text-[#527061]">
                {trackedCase.grievance.grievance_id} • Submitted {trackedCase.grievance.submission_date}
              </div>
              <h3 className="text-xl font-bold text-[#102a1e] mt-0.5">
                {trackedCase.grievance.subcategory}
              </h3>
            </div>
            <div className="flex items-center gap-2">
              <PriorityBadge priority={trackedCase.grievance.priority} />
              <StatusBadge status={trackedCase.grievance.status} />
            </div>
          </div>

          <div className="bg-white rounded-xl border border-[#cde4d8] p-4 space-y-3">
            <p className="text-sm text-[#102a1e]">{trackedCase.grievance.complaint_text}</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-[#e8f5ee]">
              <div className="flex items-center gap-1.5 text-[#2f4f3f]">
                <Building2 className="w-4 h-4 text-[#143d2b]" />
                <span>{trackedCase.grievance.department_name ?? trackedCase.grievance.department_id}</span>
              </div>
              <div className="flex items-center gap-1.5 text-[#2f4f3f]">
                <MapPin className="w-4 h-4 text-[#143d2b]" />
                <span>
                  {trackedCase.grievance.broad_location_locality}, {trackedCase.grievance.broad_location_taluka}
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-[#2f4f3f]">
                <Clock className="w-4 h-4 text-[#143d2b]" />
                <span>SLA: {trackedCase.grievance.sla_days} day(s)</span>
              </div>
            </div>
            {trackedCase.incident && (
              <div className="text-xs bg-[#f4f9f6] border border-[#cde4d8] rounded-lg px-3 py-2 text-[#143d2b]">
                Linked Incident Cluster: <strong>{trackedCase.incident.incident_id}</strong> ({trackedCase.incident.complaint_count} related reports)
              </div>
            )}
          </div>

          {trackedCase.notifications &&
            trackedCase.notifications.filter((n) => n.channel === "CITIZEN_INBOX_DEMO").length > 0 && (
              <div className="bg-white rounded-xl border border-[#cde4d8] p-4 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wide text-[#143d2b]">
                  {t.notificationsTitle}
                </div>
                {trackedCase.notifications
                  .filter((n) => n.channel === "CITIZEN_INBOX_DEMO")
                  .map((n) => (
                    <div
                      key={n.notification_id}
                      className="text-xs rounded-lg bg-[#f4f9f6] border border-[#cde4d8] px-3 py-2 text-[#102a1e]"
                    >
                      {n.message}
                    </div>
                  ))}
              </div>
            )}

          {trackedCase.infoRequests.length > 0 && (
            <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-3">
              <div className="text-sm font-bold text-amber-950">{t.infoRequestsTitle}</div>
              {trackedCase.infoRequests.map((ir) => (
                <div key={ir.request_id} className="bg-white rounded-lg p-3 border border-amber-200 space-y-2">
                  <div className="text-xs font-semibold text-[#102a1e]">
                    {ir.requested_by_name}: &ldquo;{ir.question}&rdquo;
                  </div>
                  {ir.status === "OPEN" ? (
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={infoResponseText[ir.request_id] ?? ""}
                        onChange={(e) =>
                          setInfoResponseText((prev) => ({
                            ...prev,
                            [ir.request_id]: e.target.value,
                          }))
                        }
                        placeholder={t.replyPlaceholder}
                        className="flex-1 rounded-lg border border-[#cde4d8] px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleRespondInfo(ir.request_id)}
                        className="px-3 py-1.5 rounded-lg bg-[#143d2b] text-white text-xs font-semibold"
                      >
                        {t.sendReplyBtn}
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs text-emerald-900">
                      &ldquo;{ir.citizen_response}&rdquo;
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {["Resolved", "Closed"].includes(trackedCase.grievance.status) && (
            <div className="bg-white rounded-xl border border-[#cde4d8] p-4 space-y-2.5">
              <div className="text-xs font-bold text-[#143d2b]">{t.disputeTitle}</div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  placeholder={t.disputePlaceholder}
                  className="flex-1 rounded-lg border border-[#cde4d8] bg-[#f4f9f6] px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  disabled={!disputeReason.trim()}
                  onClick={() => handleCitizenDisputeOrReopen("CITIZEN_DISPUTE")}
                  className="px-3 py-1.5 rounded-lg bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {t.disputeBtn}
                </button>
                <button
                  type="button"
                  disabled={!disputeReason.trim()}
                  onClick={() => handleCitizenDisputeOrReopen("CITIZEN_REOPEN")}
                  className="px-3 py-1.5 rounded-lg bg-amber-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {t.reopenBtn}
                </button>
              </div>
              {disputeMsg && (
                <div className="text-xs text-[#143d2b] font-medium">{disputeMsg}</div>
              )}
            </div>
          )}

          <div className="bg-white rounded-xl border border-[#cde4d8] p-4">
            <div className="text-xs font-bold uppercase tracking-wide text-[#527061] mb-3">
              {t.auditTimelineTitle}
            </div>
            <div className="space-y-2.5">
              {trackedCase.auditEvents.map((ev) => (
                <div key={ev.event_id} className="text-xs border-l-2 border-[#1b4d36] pl-3 py-0.5">
                  <div className="font-semibold text-[#102a1e]">
                    {ev.action.replace(/_/g, " ")} •{" "}
                    <span className="text-[#527061] font-normal">
                      {ev.actor_name} ({new Date(ev.created_at).toLocaleString()})
                    </span>
                  </div>
                  <div className="text-[#2f4f3f] mt-0.5">{ev.explanation}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
      </main >
    </div >
  );
}

