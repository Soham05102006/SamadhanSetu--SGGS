"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertCircle,
  Bell,
  Bot,
  Calendar,
  CheckCircle2,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  MapPin,
  Newspaper,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Trash2,
  User,
  X,
} from "lucide-react";
import { AnimatedBackground } from "@/components/core/animated-background";
import { AnimatedNumber } from "@/components/core/animated-number";
import { AiUpdateDetailsModal } from "@/components/admin/AiUpdateDetailsModal";
import { SuggestionReviewModal } from "@/components/admin/SuggestionReviewModal";
import type { AiDetectedUpdateRecord } from "@/lib/ai-civic-updates-service";
import {
  ANNOUNCEMENT_CATEGORIES,
  CATEGORY_BADGE_STYLES,
  CATEGORY_LABELS,
  getSuggestionCategoryLabel,
  isAnnouncementActive,
  type AnnouncementCategory,
  type AnnouncementPriority,
  type MunicipalAnnouncement,
  type UpdateSuggestionRecord,
} from "@/lib/announcements";

interface FormState {
  id?: string;
  titleEn: string;
  titleHi: string;
  titleMr: string;
  descriptionEn: string;
  descriptionHi: string;
  descriptionMr: string;
  category: AnnouncementCategory;
  priority: AnnouncementPriority;
  publishedAt: string;
  expiresAt: string;
  sourceUrl: string;
  isActive: boolean;
  isSample: boolean;
}

function toDateInputValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function createEmptyForm(): FormState {
  return {
    titleEn: "",
    titleHi: "",
    titleMr: "",
    descriptionEn: "",
    descriptionHi: "",
    descriptionMr: "",
    category: "IMPORTANT_NOTICES",
    priority: "normal",
    publishedAt: new Date().toISOString().slice(0, 10),
    expiresAt: "",
    sourceUrl: "",
    isActive: true,
    isSample: false,
  };
}

function announcementToForm(item: MunicipalAnnouncement): FormState {
  const titleObj =
    typeof item.title === "string"
      ? { en: item.title, hi: item.title, mr: item.title }
      : item.title;
  const descObj =
    typeof item.description === "string"
      ? { en: item.description, hi: item.description, mr: item.description }
      : item.description;

  return {
    id: item.id,
    titleEn: titleObj.en,
    titleHi: titleObj.hi === titleObj.en ? "" : titleObj.hi,
    titleMr: titleObj.mr === titleObj.en ? "" : titleObj.mr,
    descriptionEn: descObj.en,
    descriptionHi: descObj.hi === descObj.en ? "" : descObj.hi,
    descriptionMr: descObj.mr === descObj.en ? "" : descObj.mr,
    category: item.category,
    priority: item.priority,
    publishedAt: toDateInputValue(item.publishedAt),
    expiresAt: toDateInputValue(item.expiresAt),
    sourceUrl: item.sourceUrl ?? "",
    isActive: item.isActive,
    isSample: Boolean(item.isSample),
  };
}

export function AnnouncementsManagerPanel() {
  const [adminTab, setAdminTab] = useState<
    "published" | "citizen" | "ai" | "pending" | "rejected"
  >("published");
  const [announcements, setAnnouncements] = useState<MunicipalAnnouncement[]>([]);
  const [suggestions, setSuggestions] = useState<UpdateSuggestionRecord[]>([]);
  const [aiUpdates, setAiUpdates] = useState<AiDetectedUpdateRecord[]>([]);
  const [selectedSuggestion, setSelectedSuggestion] =
    useState<UpdateSuggestionRecord | null>(null);
  const [selectedAiUpdate, setSelectedAiUpdate] =
    useState<AiDetectedUpdateRecord | null>(null);
  const [aiModalMode, setAiModalMode] = useState<"DETAILS" | "APPROVE">("APPROVE");
  const [runningAiScan, setRunningAiScan] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<AnnouncementCategory | "ALL">("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ACTIVE" | "INACTIVE" | "EXPIRED">("ALL");

  const [modalOpen, setModalOpen] = useState(false);
  const [showTranslations, setShowTranslations] = useState(false);
  const [form, setForm] = useState<FormState>(createEmptyForm);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAnnouncements = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/announcements", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to load announcements.");
      }
      setAnnouncements(data.announcements ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load announcements.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadSuggestions = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/announcement-suggestions", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setSuggestions(data.suggestions ?? []);
      }
    } catch {
      // Non-fatal background poll failure
    }
  }, []);

  const loadAiUpdates = useCallback(async () => {
    try {
      const res = await fetch("/api/admin/ai-civic-updates", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        setAiUpdates(data.updates ?? []);
      }
    } catch {
      // Non-fatal background poll failure
    }
  }, []);

  const handleRunAiScan = async () => {
    setRunningAiScan(true);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/ai-civic-updates", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "AI scan failed.");
      setAiUpdates(data.updates ?? []);
      setFeedback(
        `AI analysis complete: scanned ${data.summary?.analyzedComplaints ?? 0} complaints, detected ${data.summary?.clustersDetected ?? 0} recurring civic issue(s).`
      );
      setAdminTab("ai");
    } catch (err) {
      setError(err instanceof Error ? err.message : "AI scan failed.");
    } finally {
      setRunningAiScan(false);
    }
  };

  useEffect(() => {
    void loadAnnouncements();
    void loadSuggestions();
    void loadAiUpdates();
    const timer = window.setInterval(() => {
      void loadSuggestions();
      void loadAiUpdates();
    }, 25_000);
    return () => window.clearInterval(timer);
  }, [loadAnnouncements, loadSuggestions, loadAiUpdates]);

  const pendingSuggestions = useMemo(
    () =>
      suggestions.filter(
        (s) => s.status === "PENDING" || s.status === "MORE_INFO_REQUESTED"
      ),
    [suggestions]
  );

  const rejectedSuggestions = useMemo(
    () => suggestions.filter((s) => s.status === "REJECTED"),
    [suggestions]
  );

  const pendingAiUpdates = useMemo(
    () =>
      aiUpdates.filter(
        (u) =>
          u.reviewStatus === "PENDING_REVIEW" ||
          u.reviewStatus === "VERIFICATION_REQUESTED" ||
          u.reviewStatus === "DRAFT"
      ),
    [aiUpdates]
  );

  const rejectedAiUpdates = useMemo(
    () => aiUpdates.filter((u) => u.reviewStatus === "REJECTED"),
    [aiUpdates]
  );

  const topAiAlert = pendingAiUpdates[0] ?? null;

  const counts = useMemo(() => {
    const now = new Date();
    let active = 0;
    let important = 0;
    let inactiveOrExpired = 0;
    for (const item of announcements) {
      const live = isAnnouncementActive(item, now);
      if (live) {
        active++;
        if (item.priority === "important") important++;
      } else {
        inactiveOrExpired++;
      }
    }
    return {
      total: announcements.length,
      active,
      important,
      inactiveOrExpired,
    };
  }, [announcements]);

  const filtered = useMemo(() => {
    const now = new Date();
    const q = searchQuery.trim().toLowerCase();
    return announcements.filter((item) => {
      if (categoryFilter !== "ALL" && item.category !== categoryFilter) return false;
      const isExpired =
        Boolean(item.expiresAt) &&
        !Number.isNaN(new Date(item.expiresAt!).getTime()) &&
        new Date(item.expiresAt!).getTime() <= now.getTime();
      const live = isAnnouncementActive(item, now);

      if (statusFilter === "ACTIVE" && !live) return false;
      if (statusFilter === "INACTIVE" && item.isActive) return false;
      if (statusFilter === "EXPIRED" && !isExpired) return false;

      if (!q) return true;
      const titleEn = typeof item.title === "string" ? item.title : item.title.en;
      const descEn =
        typeof item.description === "string" ? item.description : item.description.en;
      return (
        titleEn.toLowerCase().includes(q) ||
        descEn.toLowerCase().includes(q) ||
        item.id.toLowerCase().includes(q)
      );
    });
  }, [announcements, searchQuery, categoryFilter, statusFilter]);

  const openCreateModal = () => {
    setForm(createEmptyForm());
    setShowTranslations(false);
    setModalOpen(true);
    setError(null);
  };

  const openEditModal = (item: MunicipalAnnouncement) => {
    const nextForm = announcementToForm(item);
    setForm(nextForm);
    setShowTranslations(Boolean(nextForm.titleHi || nextForm.titleMr || nextForm.descriptionHi || nextForm.descriptionMr));
    setModalOpen(true);
    setError(null);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setFeedback(null);

    try {
      const payload = {
        ...(form.id ? { id: form.id } : {}),
        titleEn: form.titleEn.trim(),
        titleHi: form.titleHi.trim() || undefined,
        titleMr: form.titleMr.trim() || undefined,
        descriptionEn: form.descriptionEn.trim(),
        descriptionHi: form.descriptionHi.trim() || undefined,
        descriptionMr: form.descriptionMr.trim() || undefined,
        category: form.category,
        priority: form.priority,
        publishedAt: form.publishedAt
          ? `${form.publishedAt}T09:00:00+05:30`
          : new Date().toISOString(),
        expiresAt: form.expiresAt ? `${form.expiresAt}T23:59:59+05:30` : null,
        sourceUrl: form.sourceUrl.trim() || null,
        isActive: form.isActive,
        isSample: form.isSample,
      };

      const res = await fetch("/api/admin/announcements", {
        method: form.id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Failed to save update.");
      }

      setModalOpen(false);
      setFeedback(form.id ? "Announcement updated successfully." : "Announcement published successfully.");
      await loadAnnouncements();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save announcement.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (item: MunicipalAnnouncement) => {
    setBusyId(item.id);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/announcements", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id, isActive: !item.isActive }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to toggle status.");
      setFeedback(
        !item.isActive
          ? `Activated "${typeof item.title === "string" ? item.title : item.title.en}".`
          : `Hidden "${typeof item.title === "string" ? item.title : item.title.en}".`
      );
      await loadAnnouncements();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update status.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (item: MunicipalAnnouncement) => {
    const title = typeof item.title === "string" ? item.title : item.title.en;
    if (!window.confirm(`Delete announcement "${title}" (${item.id})?`)) return;

    setBusyId(item.id);
    setError(null);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/admin/announcements?id=${encodeURIComponent(item.id)}`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to delete announcement.");
      setFeedback(`Deleted "${title}".`);
      await loadAnnouncements();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete announcement.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FDF0EA] border border-[#F0C8B6] text-[#C65325] flex items-center justify-center shrink-0">
            <Newspaper className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-[#172033]">
              Latest Updates &amp; Public Notices
            </h1>
            <p className="text-xs text-[#45515C] mt-0.5">
              Manage announcements displayed in the landing page &ldquo;Latest Updates&rdquo; sidebar.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={runningAiScan}
            onClick={() => void handleRunAiScan()}
            className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-lg border border-[#E6D9C9] bg-[#FDF8F3] hover:bg-[#F7ECDF] text-[#25221F] text-xs font-semibold transition cursor-pointer disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#C65325] ${runningAiScan ? "animate-spin" : ""}`} />
            <span>{runningAiScan ? "Analyzing..." : "Run AI Analysis"}</span>
          </button>

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#C65325] hover:bg-[#AE451B] text-white text-xs font-semibold shadow-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add New Update</span>
          </button>
        </div>
      </div>

      {/* KPI Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Total Updates
          </p>
          <p className="text-2xl font-bold text-[#172033] mt-1">
            <AnimatedNumber value={counts.total} />
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
            Active on Site
          </p>
          <p className="text-2xl font-bold text-emerald-700 mt-1">
            <AnimatedNumber value={counts.active} />
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-[#C65325]">
            Important (Active)
          </p>
          <p className="text-2xl font-bold text-[#C65325] mt-1">
            <AnimatedNumber value={counts.important} />
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Hidden / Expired
          </p>
          <p className="text-2xl font-bold text-slate-600 mt-1">
            <AnimatedNumber value={counts.inactiveOrExpired} />
          </p>
        </div>
      </div>

      {/* Real-Time Admin Notifications: AI-Detected Issue + Citizen Suggestions */}
      {topAiAlert && adminTab !== "ai" && (
        <div className="rounded-xl bg-[#FDF8F3] border border-[#E8BFA9] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-[#25221F]">
            <Bot className="w-4 h-4 text-[#C65325] shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-[#A63D12] uppercase tracking-wide text-[10.5px]">
                NEW AI-DETECTED CIVIC ISSUE ({pendingAiUpdates.length} Pending)
              </div>
              <div className="mt-0.5">
                <strong>{topAiAlert.complaintCount}</strong> related complaints detected in{" "}
                <strong>{topAiAlert.affectedLocations}</strong> — {topAiAlert.title}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setAdminTab("ai")}
            className="h-8 px-3.5 rounded-lg bg-[#C65325] hover:bg-[#AE451B] text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            Review Suggested Update →
          </button>
        </div>
      )}

      {pendingSuggestions.length > 0 && adminTab !== "citizen" && adminTab !== "pending" && (
        <div className="rounded-xl bg-[#FDF0EA] border border-[#F0C8B6] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs font-medium text-[#A63D12]">
            <Bell className="w-4 h-4 text-[#C65325] shrink-0 animate-pulse" />
            <span>
              <strong>{pendingSuggestions.length}</strong> citizen update suggestion
              {pendingSuggestions.length > 1 ? "s" : ""} awaiting administrative review.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setAdminTab("citizen")}
            className="h-8 px-3 rounded-lg bg-[#C65325] hover:bg-[#AE451B] text-white text-xs font-semibold cursor-pointer"
          >
            Review Citizen Suggestions
          </button>
        </div>
      )}

      {/* 5-Tab Switcher */}
      <div className="bg-white rounded-xl border border-slate-200 p-2.5 shadow-2xs">
        <AnimatedBackground
          value={adminTab}
          onValueChange={(id) => {
            if (id) setAdminTab(id as typeof adminTab);
          }}
          className="rounded-lg bg-[#C65325]"
          transition={{ type: "spring", bounce: 0.2, duration: 0.3 }}
          wrapperClassName="relative flex flex-wrap gap-1.5"
        >
          <button
            type="button"
            data-id="published"
            className={`h-9 px-3.5 rounded-lg text-xs font-semibold transition-colors duration-300 cursor-pointer inline-flex items-center gap-1.5 ${
              adminTab === "published" ? "text-white" : "text-[#172033] hover:text-[#C65325]"
            }`}
          >
            <span>Published Updates</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                adminTab === "published" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
              }`}
            >
              {announcements.length}
            </span>
          </button>

          <button
            type="button"
            data-id="citizen"
            className={`h-9 px-3.5 rounded-lg text-xs font-semibold transition-colors duration-300 cursor-pointer inline-flex items-center gap-1.5 ${
              adminTab === "citizen" ? "text-white" : "text-[#172033] hover:text-[#C65325]"
            }`}
          >
            <span>Citizen Suggestions</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                adminTab === "citizen"
                  ? "bg-white/20 text-white"
                  : pendingSuggestions.length > 0
                    ? "bg-[#C65325] text-white"
                    : "bg-slate-100 text-slate-600"
              }`}
            >
              {pendingSuggestions.length}
            </span>
          </button>

          <button
            type="button"
            data-id="ai"
            className={`h-9 px-3.5 rounded-lg text-xs font-semibold transition-colors duration-300 cursor-pointer inline-flex items-center gap-1.5 ${
              adminTab === "ai" ? "text-white" : "text-[#172033] hover:text-[#C65325]"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>AI Update Suggestions</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                adminTab === "ai"
                  ? "bg-white/20 text-white"
                  : pendingAiUpdates.length > 0
                    ? "bg-[#C65325] text-white"
                    : "bg-slate-100 text-slate-600"
              }`}
            >
              {pendingAiUpdates.length}
            </span>
          </button>

          <button
            type="button"
            data-id="pending"
            className={`h-9 px-3.5 rounded-lg text-xs font-semibold transition-colors duration-300 cursor-pointer inline-flex items-center gap-1.5 ${
              adminTab === "pending" ? "text-white" : "text-[#172033] hover:text-[#C65325]"
            }`}
          >
            <span>Pending Review</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                adminTab === "pending" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
              }`}
            >
              {pendingSuggestions.length + pendingAiUpdates.length}
            </span>
          </button>

          <button
            type="button"
            data-id="rejected"
            className={`h-9 px-3.5 rounded-lg text-xs font-semibold transition-colors duration-300 cursor-pointer inline-flex items-center gap-1.5 ${
              adminTab === "rejected" ? "text-white" : "text-[#172033] hover:text-[#C65325]"
            }`}
          >
            <span>Rejected Updates</span>
            <span
              className={`px-1.5 py-0.5 rounded-full text-[10.5px] font-bold ${
                adminTab === "rejected" ? "bg-white/20 text-white" : "bg-slate-100 text-slate-700"
              }`}
            >
              {rejectedSuggestions.length + rejectedAiUpdates.length}
            </span>
          </button>
        </AnimatedBackground>
      </div>

      {/* Feedback / Error */}
      {feedback && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-xs font-medium text-emerald-800 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
      {error && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-4 py-2.5 text-xs font-medium text-rose-800 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Tab Content */}
      {adminTab === "ai" ? (
        <div className="space-y-3">
          {pendingAiUpdates.length === 0 ? (
            <div className="bg-white rounded-xl border border-[#E6D9C9] p-10 text-center space-y-2">
              <Sparkles className="w-8 h-8 text-[#C65325]/60 mx-auto" />
              <p className="text-sm font-semibold text-[#25221F]">
                No new publishable update suggestions available.
              </p>
              <p className="text-xs text-[#6B615A] max-w-md mx-auto">
                AI only suggests announcements when confirmed administrative remarks, scheduled maintenance, or verified work updates are detected.
              </p>
            </div>
          ) : (
            pendingAiUpdates.map((u) => (
              <div
                key={u.aiUpdateId}
                className="bg-[#FFFCF7] rounded-xl border border-[#E6D9C9] p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-[#C65325]/45 transition"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`px-2 py-0.5 rounded text-[10.5px] font-semibold border ${CATEGORY_BADGE_STYLES[u.category]}`}
                    >
                      {CATEGORY_LABELS[u.category].en}
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#6B615A]">
                      <MapPin className="w-3 h-3 text-[#C65325]" />
                      {u.affectedLocations}
                    </span>
                  </div>

                  <h3 className="text-sm font-semibold text-[#25221F]">{u.title}</h3>
                  <p className="text-xs text-[#45515C] line-clamp-2">
                    {u.suggestedAnnouncement}
                  </p>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#6B615A] pt-0.5">
                    <span>
                      <strong>Source:</strong> {u.generationReason}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-[#C65325]" />
                      Development Date: {toDateInputValue(u.dateRangeEnd || u.detectedAt)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setAiModalMode("APPROVE");
                      setSelectedAiUpdate(u);
                    }}
                    className="h-9 px-3.5 rounded-lg bg-[#C65325] hover:bg-[#AE451B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Review &amp; Publish</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAiModalMode("DETAILS");
                      setSelectedAiUpdate(u);
                    }}
                    className="h-9 px-3 rounded-lg border border-[#E6D9C9] bg-white hover:bg-[#F7ECDF] text-[#25221F] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      const res = await fetch("/api/admin/ai-civic-updates", {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          aiUpdateId: u.aiUpdateId,
                          action: "REJECT",
                          rejectionReason: "Dismissed by administrator",
                        }),
                      });
                      if (res.ok) {
                        setFeedback(`Dismissed suggestion "${u.title}".`);
                        await loadAiUpdates();
                      }
                    }}
                    className="h-9 px-3 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-semibold cursor-pointer"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : adminTab !== "published" ? (
        <div className="space-y-3">
          {adminTab === "pending" &&
            pendingAiUpdates.map((u) => (
              <div
                key={u.aiUpdateId}
                className="bg-white rounded-xl border border-[#F0C8B6] p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-[#FDF0EA] text-[#C65325] text-[10.5px] font-semibold inline-flex items-center gap-1">
                      <Bot className="w-3 h-3" /> AI-Detected
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">{u.aiUpdateId}</span>
                    <span className="px-2 py-0.5 rounded text-[10.5px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                      {u.complaintCount} complaints • {u.affectedLocations}
                    </span>
                  </div>
                  <h3 className="text-sm font-semibold text-[#172033]">{u.title}</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAiUpdate(u)}
                  className="h-9 px-4 rounded-lg bg-[#C65325] hover:bg-[#AE451B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>View Details</span>
                </button>
              </div>
            ))}

          {adminTab === "rejected" &&
            rejectedAiUpdates.map((u) => (
              <div
                key={u.aiUpdateId}
                className="bg-white rounded-xl border border-rose-200 p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 text-[10.5px] font-semibold">
                      AI-Detected • REJECTED
                    </span>
                    <span className="text-[11px] font-mono text-slate-500">{u.aiUpdateId}</span>
                  </div>
                  <h3 className="text-sm font-semibold text-[#172033]">{u.title}</h3>
                  {u.rejectionReason && (
                    <p className="text-xs text-rose-700">
                      <strong>Reason:</strong> {u.rejectionReason}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedAiUpdate(u)}
                  className="h-9 px-4 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>View Details</span>
                </button>
              </div>
            ))}

          {(adminTab === "citizen" || adminTab === "pending"
            ? pendingSuggestions
            : rejectedSuggestions
          ).length === 0 &&
          (adminTab === "citizen" ||
            (adminTab === "pending" && pendingAiUpdates.length === 0) ||
            (adminTab === "rejected" && rejectedAiUpdates.length === 0)) ? (
            <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-2">
              <Newspaper className="w-8 h-8 text-slate-300 mx-auto" />
              <p className="text-sm font-semibold text-[#172033]">
                {adminTab === "rejected"
                  ? "No rejected updates"
                  : "No pending citizen suggestions"}
              </p>
              <p className="text-xs text-slate-500">
                {adminTab === "rejected"
                  ? "Rejected citizen and AI suggestions are archived here."
                  : "New citizen-submitted district update suggestions will appear here automatically."}
              </p>
            </div>
          ) : (
            (adminTab === "citizen" || adminTab === "pending"
              ? pendingSuggestions
              : rejectedSuggestions
            ).map((sug) => (
              <div
                key={sug.suggestionId}
                className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-[#C65325]/40 transition"
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-mono text-slate-500">
                      {sug.suggestionId}
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10.5px] font-semibold bg-[#FDF0EA] text-[#A63D12] border border-[#F0C8B6]">
                      {getSuggestionCategoryLabel(sug.category, "en")}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10.5px] font-semibold border ${
                        sug.status === "MORE_INFO_REQUESTED"
                          ? "bg-sky-50 text-sky-800 border-sky-200"
                          : sug.status === "REJECTED"
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {sug.status.replace(/_/g, " ")}
                    </span>
                    {sug.hasAttachment && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10.5px] font-medium">
                        <Paperclip className="w-3 h-3" /> Attachment
                      </span>
                    )}
                  </div>

                  <h3 className="text-sm font-semibold text-[#172033]">{sug.title}</h3>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-600">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-[#C65325]" />
                      {sug.affectedLocation}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <User className="w-3 h-3 text-slate-400" />
                      {sug.citizenName}
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-slate-400" />
                      Submitted: {toDateInputValue(sug.createdAt)}
                    </span>
                    {sug.expectedDate && (
                      <span>Activity Date: {sug.expectedDate}</span>
                    )}
                  </div>

                  {sug.status === "REJECTED" && sug.rejectionReason && (
                    <p className="text-[11.5px] text-rose-700 pt-0.5">
                      <strong>Reason:</strong> {sug.rejectionReason}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setSelectedSuggestion(sug)}
                    className="h-9 px-4 rounded-lg bg-[#C65325] hover:bg-[#AE451B] text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View Details</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      ) : (
        <>
          {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by ID, title, or description..."
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#C65325]"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as AnnouncementCategory | "ALL")}
          className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-[#C65325]"
        >
          <option value="ALL">All Categories</option>
          {ANNOUNCEMENT_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {CATEGORY_LABELS[cat].en}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as "ALL" | "ACTIVE" | "INACTIVE" | "EXPIRED")
          }
          className="h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-[#C65325]"
        >
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active (Visible)</option>
          <option value="INACTIVE">Hidden (Inactive)</option>
          <option value="EXPIRED">Expired</option>
        </select>
      </div>

      {/* List */}
      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 flex items-center justify-center gap-2 text-xs text-slate-500">
          <Loader2 className="w-4 h-4 animate-spin" />
          <span>Loading announcements...</span>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center space-y-2">
          <Newspaper className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-semibold text-[#172033]">No announcements found</p>
          <p className="text-xs text-slate-500">
            Try clearing your filters or click &ldquo;Add New Update&rdquo; to publish one.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const title = typeof item.title === "string" ? item.title : item.title.en;
            const desc =
              typeof item.description === "string" ? item.description : item.description.en;
            const now = new Date();
            const live = isAnnouncementActive(item, now);
            const isExpired =
              Boolean(item.expiresAt) &&
              !Number.isNaN(new Date(item.expiresAt!).getTime()) &&
              new Date(item.expiresAt!).getTime() <= now.getTime();
            const busy = busyId === item.id;

            return (
              <div
                key={item.id}
                className={`bg-white rounded-xl border p-4 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                  item.priority === "important"
                    ? "border-slate-200 border-l-4 border-l-[#C65325]"
                    : "border-slate-200"
                }`}
              >
                <div className="space-y-1.5 min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] font-mono text-slate-500">{item.id}</span>
                    <span
                      className={`inline-flex items-center px-2 py-0.5 rounded text-[10.5px] font-semibold border ${CATEGORY_BADGE_STYLES[item.category]}`}
                    >
                      {CATEGORY_LABELS[item.category].en}
                    </span>
                    {item.priority === "important" && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#FDF0EA] text-[#C65325] text-[10.5px] font-semibold">
                        <AlertCircle className="w-3 h-3" />
                        Important
                      </span>
                    )}
                    {live ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10.5px] font-semibold">
                        Active
                      </span>
                    ) : isExpired ? (
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10.5px] font-semibold">
                        Expired
                      </span>
                    ) : (
                      <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 text-[10.5px] font-semibold">
                        Hidden
                      </span>
                    )}
                    <span className="inline-flex items-center px-2 py-0.5 rounded bg-slate-50 text-slate-600 border border-slate-200 text-[10px] font-medium">
                      {item.isSample ? "Sample" : "Official NMC"}
                    </span>
                  </div>

                  <h3 className="text-sm font-semibold text-[#172033]">{title}</h3>
                  <p className="text-xs text-[#45515C] line-clamp-2">{desc}</p>

                  <div className="flex items-center gap-4 text-[11px] text-slate-500 pt-0.5">
                    <span className="inline-flex items-center gap-1">
                      <Calendar className="w-3 h-3" />
                      Published: {toDateInputValue(item.publishedAt)}
                    </span>
                    {item.expiresAt && (
                      <span>Expires: {toDateInputValue(item.expiresAt)}</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleToggleActive(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-[#172033] transition disabled:opacity-50 cursor-pointer"
                  >
                    {item.isActive ? (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>Hide</span>
                      </>
                    ) : (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>Publish</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => openEditModal(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-medium text-[#172033] transition disabled:opacity-50 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleDelete(item)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-medium text-rose-700 transition disabled:opacity-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
        </>
      )}

      {/* Suggestion Review Modal */}
      <SuggestionReviewModal
        suggestion={selectedSuggestion}
        onClose={() => setSelectedSuggestion(null)}
        onActionSuccess={async (msg) => {
          setFeedback(msg);
          await Promise.all([loadSuggestions(), loadAnnouncements()]);
        }}
      />

      {/* AI-Detected Update Details Modal */}
      <AiUpdateDetailsModal
        update={selectedAiUpdate}
        initialMode={aiModalMode}
        onClose={() => setSelectedAiUpdate(null)}
        onActionSuccess={async (msg) => {
          setFeedback(msg);
          await Promise.all([loadAiUpdates(), loadAnnouncements()]);
        }}
      />

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#FDF8F3] border-b border-[#E6D9C9] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-[#FCEEE5] border border-[#F0C8B6] text-[#C65325] flex items-center justify-center shrink-0">
                  <Newspaper className="w-4 h-4" />
                </div>
                <h2 className="font-serif text-base font-bold text-[#25221F] truncate">
                  {form.id ? `Edit Update (${form.id})` : "Add New Latest Update"}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="w-8 h-8 rounded-lg border border-[#E6D9C9] bg-white hover:bg-[#F7ECDF] flex items-center justify-center text-[#25221F] transition-colors cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-5 overflow-y-auto space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] mb-1">
                    Category *
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, category: e.target.value as AnnouncementCategory }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-[#C65325]"
                  >
                    {ANNOUNCEMENT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat].en}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#172033] mb-1">
                    Priority
                  </label>
                  <select
                    value={form.priority}
                    onChange={(e) =>
                      setForm((f) => ({ ...f, priority: e.target.value as AnnouncementPriority }))
                    }
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs bg-white focus:outline-none focus:border-[#C65325]"
                  >
                    <option value="normal">Normal</option>
                    <option value="important">Important (Highlighted)</option>
                    <option value="urgent">Urgent (High Priority)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] mb-1">
                  Title (English) *
                </label>
                <input
                  type="text"
                  required
                  value={form.titleEn}
                  onChange={(e) => setForm((f) => ({ ...f, titleEn: e.target.value }))}
                  placeholder="e.g., Water Supply Maintenance in Vazirabad Zone"
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#C65325]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] mb-1">
                  Description (English) *
                </label>
                <textarea
                  required
                  rows={3}
                  value={form.descriptionEn}
                  onChange={(e) => setForm((f) => ({ ...f, descriptionEn: e.target.value }))}
                  placeholder="Enter full announcement details..."
                  className="w-full p-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#C65325]"
                />
              </div>

              <div>
                <button
                  type="button"
                  onClick={() => setShowTranslations((v) => !v)}
                  className="text-xs font-semibold text-[#C65325] hover:underline"
                >
                  {showTranslations
                    ? "− Hide Hindi / Marathi Translations"
                    : "+ Add / Edit Hindi & Marathi Translations (Optional — auto-translated from English if left blank)"}
                </button>
              </div>

              {showTranslations && (
                <div className="space-y-3 p-3.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div>
                    <label className="block text-xs font-semibold text-[#172033] mb-1">
                      Title (Hindi)
                    </label>
                    <input
                      type="text"
                      value={form.titleHi}
                      onChange={(e) => setForm((f) => ({ ...f, titleHi: e.target.value }))}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-[#C65325]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#172033] mb-1">
                      Description (Hindi)
                    </label>
                    <textarea
                      rows={2}
                      value={form.descriptionHi}
                      onChange={(e) => setForm((f) => ({ ...f, descriptionHi: e.target.value }))}
                      className="w-full p-2.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-[#C65325]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#172033] mb-1">
                      Title (Marathi)
                    </label>
                    <input
                      type="text"
                      value={form.titleMr}
                      onChange={(e) => setForm((f) => ({ ...f, titleMr: e.target.value }))}
                      className="w-full h-9 px-3 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-[#C65325]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#172033] mb-1">
                      Description (Marathi)
                    </label>
                    <textarea
                      rows={2}
                      value={form.descriptionMr}
                      onChange={(e) => setForm((f) => ({ ...f, descriptionMr: e.target.value }))}
                      className="w-full p-2.5 rounded-lg border border-slate-200 bg-white text-xs focus:outline-none focus:border-[#C65325]"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#172033] mb-1">
                    Publication Date
                  </label>
                  <input
                    type="date"
                    value={form.publishedAt}
                    onChange={(e) => setForm((f) => ({ ...f, publishedAt: e.target.value }))}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#C65325]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#172033] mb-1">
                    Expiry Date (Optional)
                  </label>
                  <input
                    type="date"
                    value={form.expiresAt}
                    onChange={(e) => setForm((f) => ({ ...f, expiresAt: e.target.value }))}
                    className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#C65325]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#172033] mb-1">
                  Official Circular / Source URL (Optional)
                </label>
                <input
                  type="url"
                  value={form.sourceUrl}
                  onChange={(e) => setForm((f) => ({ ...f, sourceUrl: e.target.value }))}
                  placeholder="https://..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-200 text-xs focus:outline-none focus:border-[#C65325]"
                />
              </div>

              <div className="flex flex-wrap items-center gap-5 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172033] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isActive}
                    onChange={(e) => setForm((f) => ({ ...f, isActive: e.target.checked }))}
                    className="rounded border-slate-300 text-[#C65325] focus:ring-[#C65325]"
                  />
                  <span>Active (Visible on Landing Page)</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-medium text-[#172033] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={!form.isSample}
                    onChange={(e) => setForm((f) => ({ ...f, isSample: !e.target.checked }))}
                    className="rounded border-slate-300 text-[#C65325] focus:ring-[#C65325]"
                  />
                  <span>Mark as Official NMC Notice</span>
                </label>
              </div>

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C65325] hover:bg-[#AE451B] text-white text-xs font-semibold disabled:opacity-60 cursor-pointer"
                >
                  {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{form.id ? "Save Changes" : "Publish Update"}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
