"use client";

import React, { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  HelpCircle,
  MapPin,
  Mic,
  MicOff,
  Search,
  ShieldAlert,
  Upload,
} from "lucide-react";
import { PublicFooter } from "@/components/PublicFooter";
import { PublicNavbar } from "@/components/PublicNavbar";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import { StatusTimeline } from "@/components/StatusTimeline";
import { UI_COPY, type LangCode } from "@/lib/i18n";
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

export function CitizenPortal() {
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const idParam = searchParams.get("id");
  const deptParam = searchParams.get("dept")?.toUpperCase() ?? "";
  const categoryParam = searchParams.get("category")?.toUpperCase() ?? "";
  const initialTab =
    tabParam === "track" ? "track" : tabParam === "help" ? "help" : "submit";

  const [lang, setLang] = useState<LangCode>("en");
  const [activeTab, setActiveTab] = useState<"submit" | "track" | "help">(initialTab);
  const [talukas, setTalukas] = useState<string[]>([]);
  const [categories, setCategories] = useState<CategoryRecord[]>([]);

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
  const [showPrivacyDetails, setShowPrivacyDetails] = useState(false);
  const [showDemoSamples, setShowDemoSamples] = useState(false);

  const t = UI_COPY[lang];

  useEffect(() => {
    if (tabParam === "track" || tabParam === "help" || tabParam === "submit") {
      setActiveTab(tabParam);
    }
    if (deptParam) {
      setPreselectedDept(deptParam);
    }
    if (categoryParam) {
      setOverrideCategoryId(categoryParam);
    }
    if (idParam) {
      setActiveTab("track");
      lookupCase(idParam);
    }
  }, [tabParam, idParam, deptParam, categoryParam]);

  useEffect(() => {
    fetch("/api/meta")
      .then((r) => r.json())
      .then((data) => {
        setTalukas(data.talukas ?? []);
        setCategories(data.categories ?? []);
      })
      .catch(() => {});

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
      <PublicNavbar activePath={activeTab} lang={lang} onChangeLang={setLang} />

      <div className="bg-[#e8f5ee] border-b border-[#cde4d8] text-[#143d2b] text-xs py-2 px-4 text-center font-medium">
        {t.demoBanner}
      </div>

      {/* Citizen Task Navigation */}
      <section className="max-w-6xl w-full mx-auto px-4 sm:px-6 pt-6 pb-4">
        <div className="bg-white rounded-2xl border border-[#cde4d8] p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#102a1e] tracking-tight">
              {t.heroTitle}
            </h1>
            <p className="mt-1 text-sm text-[#2f4f3f]">{t.heroSubtitle}</p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab("submit")}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition flex items-center gap-1.5 ${
                activeTab === "submit"
                  ? "bg-[#143d2b] text-white"
                  : "bg-[#f4f9f6] text-[#143d2b] border border-[#cde4d8] hover:bg-[#e8f5ee]"
              }`}
            >
              <FileText className="w-4 h-4" />
              {t.submitCta}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("track")}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition flex items-center gap-1.5 ${
                activeTab === "track"
                  ? "bg-[#143d2b] text-white"
                  : "bg-[#f4f9f6] text-[#143d2b] border border-[#cde4d8] hover:bg-[#e8f5ee]"
              }`}
            >
              <Search className="w-4 h-4" />
              {t.trackCta}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("help")}
              className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold transition flex items-center gap-1.5 ${
                activeTab === "help"
                  ? "bg-[#143d2b] text-white"
                  : "bg-[#f4f9f6] text-[#143d2b] border border-[#cde4d8] hover:bg-[#e8f5ee]"
              }`}
            >
              <HelpCircle className="w-4 h-4" />
              Help
            </button>
          </div>
        </div>
      </section>

      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 pb-14 flex-1">
        {activeTab === "help" ? (
          <div className="bg-white rounded-2xl border border-[#cde4d8] p-6 shadow-sm space-y-5">
            <h2 className="text-lg font-bold text-[#143d2b]">How SamadhanSetu Works for Citizens</h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-sm">
              <div className="p-4 rounded-xl bg-[#f4f9f6] border border-[#cde4d8] space-y-1.5">
                <div className="font-bold text-[#143d2b]">1. Submit in Your Language</div>
                <p className="text-xs text-[#2f4f3f] leading-relaxed">
                  Write or speak your complaint in English, Hindi, or Marathi. Attach photos or PDFs if helpful.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#f4f9f6] border border-[#cde4d8] space-y-1.5">
                <div className="font-bold text-[#143d2b]">2. Review &amp; Confirm</div>
                <p className="text-xs text-[#2f4f3f] leading-relaxed">
                  Check the suggested category, responsible department, and SLA before confirming. Sensitive cases protect your identity automatically.
                </p>
              </div>
              <div className="p-4 rounded-xl bg-[#f4f9f6] border border-[#cde4d8] space-y-1.5">
                <div className="font-bold text-[#143d2b]">3. Track &amp; Respond</div>
                <p className="text-xs text-[#2f4f3f] leading-relaxed">
                  Use your Grievance ID to view progress, reply to officer information requests, or dispute/reopen resolved cases.
                </p>
              </div>
            </div>
          </div>
        ) : activeTab === "submit" ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-8">
              {submittedReceipt ? (
                <div className="bg-[#e8f5ee] border border-[#a3d1ba] rounded-2xl p-6 sm:p-8 shadow-sm">
                  <div className="flex items-start gap-3">
                    <CheckCircle2 className="w-7 h-7 text-[#143d2b] shrink-0 mt-0.5" />
                    <div className="w-full">
                      <h2 className="text-xl font-bold text-[#102a1e]">{t.receiptTitle}</h2>
                      <p className="text-sm text-[#2f4f3f] mt-1">{t.receiptSubtitle}</p>
                      <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="bg-white rounded-xl p-3 border border-[#cde4d8]">
                          <div className="text-xs text-[#527061]">{t.grievanceIdLabel}</div>
                          <div className="text-lg font-bold text-[#143d2b]">{submittedReceipt.grievanceId}</div>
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
                          className="px-4 py-2.5 rounded-xl bg-[#143d2b] text-white text-sm font-semibold hover:bg-[#1b4d36]"
                        >
                          {t.trackBtn}: {submittedReceipt.grievanceId}
                        </button>
                        <button
                          type="button"
                          onClick={() => setSubmittedReceipt(null)}
                          className="px-4 py-2.5 rounded-xl bg-white border border-[#cde4d8] text-[#143d2b] text-sm font-semibold hover:bg-[#f4f9f6]"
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
                  className="bg-white rounded-2xl border border-[#cde4d8] p-5 sm:p-6 shadow-sm space-y-6"
                >
                  {(preselectedDept || overrideCategoryId) && (
                    <div className="rounded-xl bg-[#e8f5ee] border border-[#cde4d8] px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#143d2b]">
                      <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 shrink-0" />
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
                        className="font-semibold underline hover:text-[#102a1e]"
                      >
                        Clear
                      </button>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="citizen-complaint-text" className="text-sm font-bold text-[#143d2b]">
                        {t.step1Title}
                      </label>
                      {voiceSupported ? (
                        <button
                          type="button"
                          onClick={toggleVoice}
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition ${
                            listening
                              ? "bg-rose-50 text-rose-800 border-rose-300"
                              : "bg-[#f4f9f6] text-[#143d2b] border-[#cde4d8] hover:bg-[#e8f5ee]"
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
                      <div className="rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                        {voiceNotice}
                      </div>
                    )}
                    <textarea
                      id="citizen-complaint-text"
                      required
                      rows={4}
                      value={complaintText}
                      onChange={(e) => setComplaintText(e.target.value)}
                      placeholder={t.complaintPlaceholder}
                      className="w-full rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-3.5 py-2.5 text-sm text-[#102a1e]"
                    />

                    <div className="pt-1">
                      <button
                        type="button"
                        onClick={() => setShowDemoSamples((v) => !v)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-[#527061] hover:text-[#143d2b]"
                      >
                        {showDemoSamples ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                        {t.demoSamplesToggle}
                      </button>
                      {showDemoSamples && (
                        <div className="mt-2 p-3 rounded-xl bg-[#f4f9f6] border border-[#cde4d8] flex flex-wrap gap-2 text-xs">
                          <button
                            type="button"
                            onClick={() => {
                              setLang("en");
                              setComplaintText("Water pipeline is leaking continuously near Mukhed Town main road and wasting water.");
                              setTaluka("Mukhed");
                              setLocality("Mukhed Town");
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white border border-[#cde4d8] text-[#143d2b] hover:bg-[#e8f5ee]"
                          >
                            Pipeline Leak (EN)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setLang("mr");
                              setComplaintText("रस्त्यावर मोठा खड्डा पडला आहे, नांदेड वजिराबाद परिसरात अपघात होण्याचा धोका आहे.");
                              setTaluka("Nanded");
                              setLocality("Vazirabad");
                            }}
                            className="px-2.5 py-1 rounded-lg bg-white border border-[#cde4d8] text-[#143d2b] hover:bg-[#e8f5ee]"
                          >
                            रस्ता खड्डा (MR)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setLang("hi");
                              setComplaintText("किनवट में बिजली का तार खुला लटक रहा है, तुरंत जांच की आवश्यकता है।");
                              setTaluka("Kinwat");
                              setLocality("Kinwat Town");
                            }}
                            className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-900 border border-rose-200 hover:bg-rose-100"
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
                            className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 border border-amber-200 hover:bg-amber-100"
                          >
                            Missing Location (HI)
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[#e8f5ee] space-y-3">
                    <div className="text-sm font-bold text-[#143d2b]">{t.step2Title}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="citizen-taluka" className="block text-xs font-semibold text-[#2f4f3f] mb-1">
                          {t.talukaLabel}
                        </label>
                        <select
                          id="citizen-taluka"
                          value={taluka}
                          onChange={(e) => setTaluka(e.target.value)}
                          className="w-full rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-3 py-2 text-sm text-[#102a1e]"
                        >
                          <option value="">{t.talukaAutoOption}</option>
                          {talukas.map((tk) => (
                            <option key={tk} value={tk}>
                              {tk}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label htmlFor="citizen-locality" className="block text-xs font-semibold text-[#2f4f3f] mb-1">
                          {t.localityLabel}
                        </label>
                        <input
                          id="citizen-locality"
                          type="text"
                          value={locality}
                          onChange={(e) => setLocality(e.target.value)}
                          placeholder={t.localityPlaceholder}
                          className="w-full rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-3 py-2 text-sm text-[#102a1e]"
                        />
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-[#e8f5ee] space-y-4">
                    <div className="text-sm font-bold text-[#143d2b]">{t.step3Title}</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label htmlFor="citizen-name" className="block text-xs font-semibold text-[#2f4f3f] mb-1">
                          {t.nameLabel}
                        </label>
                        <input
                          id="citizen-name"
                          type="text"
                          value={citizenName}
                          onChange={(e) => setCitizenName(e.target.value)}
                          className="w-full rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-3 py-2 text-sm text-[#102a1e]"
                        />
                      </div>
                      <div>
                        <label htmlFor="citizen-contact" className="block text-xs font-semibold text-[#2f4f3f] mb-1">
                          {t.contactLabel}
                        </label>
                        <input
                          id="citizen-contact"
                          type="text"
                          value={citizenContact}
                          onChange={(e) => setCitizenContact(e.target.value)}
                          className="w-full rounded-xl border border-[#cde4d8] bg-[#f4f9f6] px-3 py-2 text-sm text-[#102a1e]"
                        />
                      </div>
                    </div>

                    <div>
                      <span className="block text-xs font-semibold text-[#2f4f3f] mb-1.5">{t.attachLabel}</span>
                      <label className="flex items-center justify-center gap-2 rounded-xl border-2 border-dashed border-[#a3d1ba] bg-[#f4f9f6] px-4 py-3.5 text-xs text-[#2f4f3f] cursor-pointer hover:bg-[#e8f5ee] transition">
                        <Upload className="w-4 h-4 text-[#143d2b]" />
                        <span>
                          {files.length > 0
                            ? `${files.length} file(s) selected: ${files.map((f) => f.name).join(", ")}`
                            : "JPG, PNG, or PDF"}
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
                  </div>

                  {submitError && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm px-4 py-2.5">
                      {submitError}
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={analyzing}
                    className="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-[#143d2b] hover:bg-[#1b4d36] text-white text-sm font-semibold shadow-sm disabled:opacity-60 transition"
                  >
                    {analyzing ? t.analyzingBtn : t.analyzeBtn}
                  </button>
                </form>
              ) : (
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
                        <div className="text-xs text-[#527061]">{t.deptLabel}</div>
                        <div className="mt-1 text-sm font-semibold text-[#143d2b]">
                          {preview.department.department_name}
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[#527061]">{t.prioritySlaLabel}</div>
                        <div className="mt-1 flex items-center gap-2">
                          <PriorityBadge priority={preview.priority} />
                          <span className="text-xs font-medium text-[#2f4f3f]">
                            {preview.category.sla_days} day(s) SLA
                          </span>
                        </div>
                      </div>
                      <div>
                        <div className="text-xs text-[#527061]">{t.locationLabel}</div>
                        <div className="mt-1 text-sm font-medium text-[#102a1e]">
                          {preview.locality || "Unspecified"}, {preview.taluka || "Unspecified"}
                        </div>
                      </div>
                    </div>

                    <div className="text-xs text-[#527061] border-t border-[#e8f5ee] pt-2.5">
                      {preview.policyRationale}
                    </div>
                  </div>

                  {submitError && (
                    <div className="rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-sm px-4 py-2.5">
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
                      {submitting ? t.submittingBtn : t.confirmBtn}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreview(null)}
                      className="px-4 py-2.5 rounded-xl bg-white border border-[#cde4d8] text-[#143d2b] text-sm font-semibold hover:bg-[#f4f9f6]"
                    >
                      {t.backEditBtn}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <aside className="lg:col-span-4 space-y-4">
              <div className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3">
                <h3 className="font-bold text-sm text-[#143d2b] flex items-center gap-2">
                  <ShieldAlert className="w-4 h-4" />
                  {t.privacyTitle}
                </h3>
                <p className="text-xs text-[#2f4f3f] leading-relaxed">{t.privacyBrief}</p>
                <button
                  type="button"
                  onClick={() => setShowPrivacyDetails((v) => !v)}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#143d2b] hover:underline"
                >
                  {showPrivacyDetails ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  {showPrivacyDetails ? t.privacyLessBtn : t.privacyMoreBtn}
                </button>
                {showPrivacyDetails && (
                  <ul className="pt-2 border-t border-[#e8f5ee] space-y-2 text-xs text-[#2f4f3f] leading-relaxed">
                    <li>
                      • <strong>Mandatory Confirmation:</strong> You always review and confirm the AI-structured category before submission.
                    </li>
                    <li>
                      • <strong>Sensitive Case Protection:</strong> Women safety, child protection, public safety threats, exposed wires, and confidential health cases hide your identity and never auto-close.
                    </li>
                    <li>
                      • <strong>Traceable Cases:</strong> Each citizen keeps an individual Grievance ID and private status.
                    </li>
                  </ul>
                )}
              </div>
            </aside>
          </div>
        ) : (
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
                <span className="text-[#527061]">Sample IDs:</span>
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

            <div className="bg-white rounded-2xl border border-[#cde4d8] p-5 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#143d2b]">
                  {t.myCasesTitle} ({myHistory?.total ?? 0})
                </h3>
                {loadingHistory && <span className="text-xs text-[#527061]">Loading...</span>}
              </div>
              {!myHistory || myHistory.items.length === 0 ? (
                <p className="text-xs text-[#527061]">{loadingHistory ? "Loading..." : t.noCasesMsg}</p>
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
                        <StatusBadge status={item.status} />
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
              <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-xl p-4 text-sm">
                {trackError}
              </div>
            )}

            {trackedCase && (
              <div className="bg-[#e8f5ee] rounded-2xl border border-[#a3d1ba] p-5 sm:p-6 shadow-sm space-y-5">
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

                <StatusTimeline
                  status={trackedCase.grievance.status}
                  labels={{
                    submitted: t.stepSubmitted,
                    review: t.stepReview,
                    action: t.stepAction,
                    resolved: t.stepResolved,
                  }}
                />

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
                          <div className="flex flex-col sm:flex-row gap-2">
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
                          <div className="text-xs text-emerald-900">&ldquo;{ir.citizen_response}&rdquo;</div>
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
                    {disputeMsg && <div className="text-xs text-[#143d2b] font-medium">{disputeMsg}</div>}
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
        )}
      </main>

      <PublicFooter />
    </div>
  );
}

