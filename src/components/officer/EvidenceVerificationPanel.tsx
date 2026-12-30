"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  AlertTriangle,
  CheckCircle2,
  MapPin,
  Maximize2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from "lucide-react";

const TaskLeafletMap = dynamic(() => import("@/components/shared/TaskLeafletMap"), {
  ssr: false,
  loading: () => (
    <div className="h-44 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center text-[11px] text-[#64748B]">
      Loading map...
    </div>
  ),
});
import {
  REJECTION_REASON_PRESETS,
  type OfficerDecisionType,
  type VerificationReportView,
} from "@/lib/evidence-verification/verification-types";

interface QueueItem {
  verification_id: string;
  grievance_id: string;
  task_id: string;
  evidence_id: string;
  original_attachment_id: string | null;
  version_number: number;
  verification_status: string;
  duplicate_result: string | null;
  location_result: string | null;
  visual_comparison_result: string | null;
  warning_count: number;
  category: string;
  department_name: string;
  field_worker_name: string;
  created_at: string;
}

const STATUS_BADGE: Record<string, string> = {
  VERIFIED_FOR_REVIEW: "bg-blue-50 text-blue-800 border-blue-200",
  REVIEW_REQUIRED: "bg-amber-50 text-amber-800 border-amber-200",
  SUSPICIOUS: "bg-red-50 text-red-800 border-red-200",
  APPROVED: "bg-emerald-50 text-emerald-800 border-emerald-200",
  REJECTED: "bg-rose-50 text-rose-800 border-rose-200",
  ADDITIONAL_EVIDENCE_REQUIRED: "bg-orange-50 text-orange-800 border-orange-200",
  PENDING: "bg-slate-100 text-slate-700 border-slate-200",
};

export function EvidenceVerificationPanel({
  grievanceIdFilter,
}: {
  grievanceIdFilter?: string;
}) {
  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [report, setReport] = useState<VerificationReportView | null>(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [decisionBusy, setDecisionBusy] = useState(false);
  const [reasonCode, setReasonCode] = useState("INSUFFICIENT_EVIDENCE");
  const [customReason, setCustomReason] = useState("");
  const [feedback, setFeedback] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; label: string } | null>(null);
  const [geminiBusy, setGeminiBusy] = useState(false);

  const runGeminiCompare = async () => {
    if (!report) return;
    setGeminiBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/evidence-verification/${encodeURIComponent(report.verification_id)}/gemini-compare`,
        { method: "POST" }
      );
      const data = await res.json();
      if (!res.ok || !data?.ok) {
        setFeedback({
          type: "err",
          text: data?.error || "Gemini comparison unavailable. Manual review remains required.",
        });
        return;
      }
      setFeedback({
        type: "ok",
        text: `Gemini AI comparison completed (${data.gemini?.assessment || "inconclusive"}). Officer decision is still required.`,
      });
      const refreshed = await fetch(
        `/api/evidence-verification/${encodeURIComponent(report.verification_id)}`,
        { cache: "no-store" }
      );
      if (refreshed.ok) {
        const d = await refreshed.json();
        setReport(d?.verification ?? null);
      }
    } catch {
      setFeedback({ type: "err", text: "Could not reach Gemini comparison endpoint." });
    } finally {
      setGeminiBusy(false);
    }
  };

  const loadQueue = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/officer/evidence-verification?status=${encodeURIComponent(statusFilter)}`,
        { cache: "no-store" }
      );
      if (res.ok) {
        const data = (await res.json()) as { items?: QueueItem[] };
        const items = (data.items || []).filter((i) =>
          grievanceIdFilter ? i.grievance_id === grievanceIdFilter : true
        );
        setQueue(items);
        if (items.length > 0 && !selectedId) {
          setSelectedId(items[0].verification_id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [statusFilter, grievanceIdFilter, selectedId]);

  useEffect(() => {
    void loadQueue();
  }, [loadQueue]);

  useEffect(() => {
    if (!selectedId) {
      setReport(null);
      return;
    }
    setDetailLoading(true);
    fetch(`/api/evidence-verification/${encodeURIComponent(selectedId)}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setReport(d?.verification ?? null))
      .finally(() => setDetailLoading(false));
  }, [selectedId]);

  const submitDecision = async (decision: OfficerDecisionType) => {
    if (!report) return;
    setDecisionBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(
        `/api/officer/evidence-verification/${encodeURIComponent(report.verification_id)}/decision`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            decision,
            reasonCode: decision === "APPROVED" ? undefined : reasonCode,
            reasonText: customReason.trim() || undefined,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setFeedback({ type: "err", text: data.error || "Unable to record decision." });
        return;
      }
      setFeedback({ type: "ok", text: `Decision recorded: ${decision}.` });
      setReport(data.verification ?? null);
      setCustomReason("");
      await loadQueue();
    } finally {
      setDecisionBusy(false);
    }
  };

  return (
    <div className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#142B4A]" />
          <h3 className="text-sm font-bold text-[#142B4A]">Field Evidence Verification</h3>
        </div>
        <div className="flex items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-8 rounded-lg border border-slate-200 bg-white px-2 text-xs"
          >
            <option value="ALL">All Statuses</option>
            <option value="SUSPICIOUS">Suspicious</option>
            <option value="REVIEW_REQUIRED">Review Required</option>
            <option value="VERIFIED_FOR_REVIEW">Ready for Review</option>
            <option value="APPROVED">Approved</option>
            <option value="REJECTED">Rejected</option>
            <option value="ADDITIONAL_EVIDENCE_REQUIRED">Additional Evidence</option>
          </select>
          <button
            type="button"
            onClick={loadQueue}
            className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white inline-flex items-center gap-1 font-semibold cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>

      {queue.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-[#64748B]">
          No automated evidence verification records found for this filter yet. Records are created automatically when field staff upload completion photos.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Verification Queue */}
          <div className="lg:col-span-5 space-y-2 max-h-[540px] overflow-y-auto pr-1">
            {queue.map((item) => (
              <button
                key={item.verification_id}
                type="button"
                onClick={() => {
                  setSelectedId(item.verification_id);
                  setFeedback(null);
                }}
                className={`w-full text-left rounded-lg border p-3 transition cursor-pointer ${
                  selectedId === item.verification_id
                    ? "border-[#142B4A] bg-blue-50/40"
                    : "border-slate-200 bg-white hover:bg-slate-50"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-[#142B4A]">{item.grievance_id}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                      STATUS_BADGE[item.verification_status] ?? STATUS_BADGE.PENDING
                    }`}
                  >
                    {item.verification_status}
                  </span>
                </div>
                <div className="mt-1 text-[11px] text-[#475569]">
                  {item.task_id} • {item.field_worker_name} • {item.category}
                </div>
                <div className="mt-1 flex items-center justify-between text-[10px] text-[#64748B]">
                  <span>v{item.version_number} • {item.department_name}</span>
                  {item.warning_count > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-amber-700 font-semibold">
                      <AlertTriangle className="w-3 h-3" /> {item.warning_count} warning(s)
                    </span>
                  )}
                </div>
              </button>
            ))}
          </div>

          {/* Detail Panel */}
          <div className="lg:col-span-7 rounded-lg border border-slate-200 bg-white p-4 space-y-4">
            {detailLoading ? (
              <div className="py-8 text-center text-[#64748B]">Loading verification report...</div>
            ) : !report ? (
              <div className="py-8 text-center text-[#64748B]">Select a verification item to inspect.</div>
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
                  <div>
                    <div className="font-mono font-bold text-sm text-[#142B4A]">
                      {report.verification_id} (v{report.version_number})
                    </div>
                    <div className="text-[11px] text-[#64748B]">
                      {report.grievance_id} • {report.task_id} • {report.evidence_id}
                    </div>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-[10px] font-bold border ${
                      STATUS_BADGE[report.verification_status] ?? STATUS_BADGE.PENDING
                    }`}
                  >
                    {report.verification_status}
                  </span>
                </div>

                {/* Gemini Multimodal Before & After Comparison Trigger */}
                <div className="rounded-lg border border-[#E9DDD0] bg-[#FDF8F3] p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] font-bold text-[#15110E]">
                      Gemini AI Before &amp; After Comparison (Advisory Only)
                    </div>
                    <button
                      type="button"
                      disabled={geminiBusy || !report.original_attachment_id}
                      onClick={() => void runGeminiCompare()}
                      className="inline-flex items-center gap-1.5 rounded bg-[#C24A18] hover:bg-[#A63D12] px-3 py-1.5 text-[11px] font-semibold text-white cursor-pointer disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${geminiBusy ? "animate-spin" : ""}`} />
                      {geminiBusy ? "Comparing..." : "Run Gemini Comparison"}
                    </button>
                  </div>
                  {(() => {
                    const gCheck = report.checks?.find(
                      (c) => c.check_key === "gemini_multimodal_comparison"
                    );
                    if (!gCheck) {
                      return (
                        <p className="text-[11px] text-[#6B615A]">
                          Run Gemini to visually compare the Before and After photos and list
                          visible improvements, remaining defects, and limitations. Officers make
                          the final decision.
                        </p>
                      );
                    }
                    const d = (gCheck.details || {}) as Record<string, unknown>;
                    const improvements = Array.isArray(d.visible_improvements)
                      ? (d.visible_improvements as string[])
                      : [];
                    const remaining = Array.isArray(d.remaining_defects)
                      ? (d.remaining_defects as string[])
                      : [];
                    const limitations = Array.isArray(d.limitations)
                      ? (d.limitations as string[])
                      : [];
                    return (
                      <div className="rounded border border-[#E9DDD0] bg-white p-2.5 text-[11px] space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[#C24A18]">
                            Advisory Assessment: {String(d.assessment || "inconclusive")}
                          </span>
                          <span className="font-mono text-[10px] text-[#6B615A]">
                            {String(d.model_name || "google-gemini")}
                          </span>
                        </div>
                        <p className="text-[#2B2420]">{gCheck.summary}</p>
                        {improvements.length > 0 && (
                          <div className="text-emerald-800">
                            <span className="font-semibold">Visible improvements:</span>{" "}
                            {improvements.join("; ")}
                          </div>
                        )}
                        {remaining.length > 0 && (
                          <div className="text-rose-800">
                            <span className="font-semibold">Remaining defects:</span>{" "}
                            {remaining.join("; ")}
                          </div>
                        )}
                        {limitations.length > 0 && (
                          <div className="text-[#6B615A] text-[10px]">
                            <span className="font-semibold">Limitations:</span>{" "}
                            {limitations.join("; ")}
                          </div>
                        )}
                        <div className="border-t border-[#EFE4D7] pt-1 text-[10px] font-medium text-[#4A423B]">
                          AI-generated assessment. Final verification requires authorized human approval.
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Before / After Comparison */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="rounded-lg border border-slate-200 p-2 bg-slate-50 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase text-[#64748B]">
                      <span>Before (Citizen Original)</span>
                      {report.original_attachment_id && (
                        <button
                          type="button"
                          onClick={() =>
                            setLightboxUrl({
                              url: `/api/attachments/${encodeURIComponent(report.original_attachment_id!)}`,
                              label: `Before – ${report.grievance_id} (${report.original_attachment_id})`,
                            })
                          }
                          className="inline-flex items-center gap-0.5 text-[#142B4A] hover:underline cursor-pointer"
                        >
                          <Maximize2 className="w-3 h-3" /> Zoom
                        </button>
                      )}
                    </div>
                    {report.original_attachment_id ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={`/api/attachments/${encodeURIComponent(report.original_attachment_id)}`}
                        alt="Original citizen complaint"
                        onClick={() =>
                          setLightboxUrl({
                            url: `/api/attachments/${encodeURIComponent(report.original_attachment_id!)}`,
                            label: `Before – ${report.grievance_id} (${report.original_attachment_id})`,
                          })
                        }
                        className="w-full h-40 object-cover rounded border border-slate-200 bg-white cursor-zoom-in"
                      />
                    ) : (
                      <div className="h-40 flex items-center justify-center text-[11px] text-[#64748B] border border-dashed border-slate-300 rounded">
                        No original photo attached
                      </div>
                    )}
                  </div>
                  <div className="rounded-lg border border-slate-200 p-2 bg-slate-50 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase text-[#64748B]">
                      <span>After (Field Completion)</span>
                      <button
                        type="button"
                        onClick={() =>
                          setLightboxUrl({
                            url: `/api/field-staff/evidence/${encodeURIComponent(report.evidence_id)}`,
                            label: `After – ${report.task_id} (${report.evidence_id})`,
                          })
                        }
                        className="inline-flex items-center gap-0.5 text-[#142B4A] hover:underline cursor-pointer"
                      >
                        <Maximize2 className="w-3 h-3" /> Zoom
                      </button>
                    </div>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={`/api/field-staff/evidence/${encodeURIComponent(report.evidence_id)}`}
                      alt="Field completion evidence"
                      onClick={() =>
                        setLightboxUrl({
                          url: `/api/field-staff/evidence/${encodeURIComponent(report.evidence_id)}`,
                          label: `After – ${report.task_id} (${report.evidence_id})`,
                        })
                      }
                      className="w-full h-40 object-cover rounded border border-slate-200 bg-white cursor-zoom-in"
                    />
                  </div>
                </div>

                {/* Checks Summary */}
                <div className="space-y-1.5">
                  {report.checks.map((ch) => (
                    <div
                      key={ch.check_id}
                      className="rounded border border-slate-200 px-3 py-2 flex items-start justify-between gap-2"
                    >
                      <div>
                        <div className="font-semibold text-[#0F172A]">{ch.check_label}</div>
                        <div className="text-[11px] text-[#475569]">{ch.summary}</div>
                      </div>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          ch.status === "PASSED"
                            ? "bg-emerald-50 text-emerald-700"
                            : ch.status === "SUSPICIOUS"
                              ? "bg-red-50 text-red-700"
                              : ch.status === "WARNING"
                                ? "bg-amber-50 text-amber-700"
                                : "bg-slate-100 text-slate-600"
                        }`}
                      >
                        {ch.status}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Location & Metadata Snippet */}
                {report.details.location && (
                  <div className="rounded border border-slate-200 bg-slate-50 p-2.5 space-y-2 text-[11px]">
                    <div className="flex items-start gap-2">
                      <MapPin className="w-4 h-4 text-[#142B4A] shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold">GPS Check:</span> {report.details.location.status} (tolerance {report.details.location.toleranceMeters}m)
                        {report.details.location.distanceSubmittedToCitizenMeters !== null && (
                          <span> • Submitted distance: <strong>{report.details.location.distanceSubmittedToCitizenMeters}m</strong></span>
                        )}
                        {report.details.location.distanceExifToCitizenMeters !== null && (
                          <span> • EXIF distance: <strong>{report.details.location.distanceExifToCitizenMeters}m</strong></span>
                        )}
                      </div>
                    </div>
                    {(report.details.location.submittedCoords || report.details.location.citizenCoords) && (
                      <div className="h-44 rounded overflow-hidden border border-slate-200">
                        <TaskLeafletMap
                          lat={(report.details.location.submittedCoords ?? report.details.location.citizenCoords)!.lat}
                          lng={(report.details.location.submittedCoords ?? report.details.location.citizenCoords)!.lng}
                          title={report.details.location.submittedCoords ? "Submitted Field Location" : "Citizen Complaint Location"}
                          subtitle={`${report.grievance_id} • ${report.details.location.status}`}
                        />
                      </div>
                    )}
                  </div>
                )}

                {report.details.metadata && (
                  <div className="rounded border border-slate-200 bg-slate-50 p-2.5 text-[11px] grid grid-cols-2 gap-x-4 gap-y-1">
                    <div><span className="font-semibold">Format:</span> {report.details.metadata.format}</div>
                    <div><span className="font-semibold">Dimensions:</span> {report.details.metadata.width ?? "?"}x{report.details.metadata.height ?? "?"}px</div>
                    <div><span className="font-semibold">EXIF Date:</span> {report.details.metadata.exifDateTime || "Unavailable"}</div>
                    <div><span className="font-semibold">EXIF GPS:</span> {report.details.metadata.hasExifGps ? `${report.details.metadata.exifLat}, ${report.details.metadata.exifLng}` : "Unavailable"}</div>
                    <div><span className="font-semibold">Device:</span> {[report.details.metadata.cameraMake, report.details.metadata.cameraModel].filter(Boolean).join(" ") || "Unavailable"}</div>
                    <div className="truncate"><span className="font-semibold">SHA-256:</span> <span className="font-mono text-[10px]">{report.details.metadata.sha256.slice(0, 16)}…</span></div>
                  </div>
                )}

                <div className="rounded border border-blue-200 bg-blue-50/70 px-3 py-2 text-[10.5px] text-blue-900 flex items-start gap-1.5">
                  <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{report.confidence_note}</span>
                </div>

                {/* Officer Decision Panel */}
                <div className="border-t border-slate-200 pt-3 space-y-2">
                  <div className="font-bold text-[#142B4A]">Officer Decision</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={reasonCode}
                      onChange={(e) => setReasonCode(e.target.value)}
                      className="h-8 rounded border border-slate-200 bg-white px-2"
                    >
                      {REJECTION_REASON_PRESETS.map((p) => (
                        <option key={p.code} value={p.code}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      value={customReason}
                      onChange={(e) => setCustomReason(e.target.value)}
                      placeholder="Notes or custom rejection reason..."
                      className="h-8 rounded border border-slate-200 bg-white px-2.5"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={decisionBusy}
                      onClick={() => submitDecision("APPROVED")}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                    </button>
                    <button
                      type="button"
                      disabled={decisionBusy}
                      onClick={() => submitDecision("REJECTED")}
                      className="px-3 py-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 text-white font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <XCircle className="w-3.5 h-3.5" /> Reject
                    </button>
                    <button
                      type="button"
                      disabled={decisionBusy}
                      onClick={() => submitDecision("ADDITIONAL_EVIDENCE_REQUIRED")}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Request Additional Evidence
                    </button>
                    <button
                      type="button"
                      disabled={decisionBusy}
                      onClick={() => submitDecision("SENT_BACK")}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-[#334155] font-semibold cursor-pointer disabled:opacity-50"
                    >
                      Send Back
                    </button>
                  </div>
                  {feedback && (
                    <div
                      className={`text-[11px] font-medium ${
                        feedback.type === "ok" ? "text-emerald-700" : "text-rose-700"
                      }`}
                    >
                      {feedback.text}
                    </div>
                  )}
                </div>

                {/* Review History */}
                {report.reviews.length > 0 && (
                  <div className="border-t border-slate-200 pt-2 space-y-1">
                    <div className="font-bold text-[#142B4A]">Review History</div>
                    {report.reviews.map((r) => (
                      <div key={r.review_id} className="text-[11px] text-[#475569] flex justify-between gap-2">
                        <span>
                          <strong>{r.decision}</strong> by {r.reviewer_name} ({r.reviewer_role})
                          {r.reason_text ? ` — ${r.reason_text}` : r.reason_code ? ` — ${r.reason_code}` : ""}
                        </span>
                        <span className="text-[#94A3B8] shrink-0">{r.created_at.slice(0, 10)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {lightboxUrl && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <div
            className="bg-white rounded-xl max-w-4xl w-full p-3 space-y-2"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between text-xs font-semibold text-[#142B4A]">
              <span>{lightboxUrl.label}</span>
              <button
                type="button"
                onClick={() => setLightboxUrl(null)}
                className="p-1 rounded hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={lightboxUrl.url}
              alt={lightboxUrl.label}
              className="w-full max-h-[75vh] object-contain rounded bg-slate-100"
            />
          </div>
        </div>
      )}
    </div>
  );
}
