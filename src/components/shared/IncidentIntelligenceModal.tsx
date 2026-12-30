"use client";

import React, { useCallback, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import {
  Building2,
  Camera,
  History,
  Link2,
  Loader2,
  MapPin,
  Split,
  Users,
  X,
} from "lucide-react";
import { PriorityBadge, StatusBadge } from "@/components/Badges";
import type { IncidentMapPoint } from "./IncidentClusterMap";

const IncidentClusterMap = dynamic(() => import("./IncidentClusterMap"), {
  ssr: false,
  loading: () => (
    <div className="h-[260px] w-full rounded-xl border border-[#E7DDD1] bg-[#FAF5EE] flex items-center justify-center text-xs text-[#6E655D]">
      Loading incident cluster map...
    </div>
  ),
});

interface DetailPayload {
  incident: {
    incident_id: string;
    title: string;
    department_id: string;
    department_name: string;
    taluka: string;
    locality: string;
    status: string;
    priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
    complaint_count: number;
    distinctCitizenCount: number;
    firstReportedAt: string;
    latestReportedAt: string;
    primaryComplaint: { grievance_id: string; complaint_text: string; submission_date: string } | null;
  };
  members: Array<{
    grievance_id: string;
    complaint_text: string;
    language: string;
    status: string;
    priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
    submission_date: string;
    locality: string;
    taluka: string;
    citizen_name: string;
  }>;
  photos: Array<{
    photo_id: string;
    grievance_id: string;
    category: string;
    original_name: string;
    url: string;
  }>;
  mapPoints: IncidentMapPoint[];
  history: Array<{
    audit_id: string;
    grievance_id: string;
    action: string;
    actor_name: string;
    actor_role: string;
    reason: string;
    created_at: string;
  }>;
}

export function IncidentIntelligenceModal({
  incidentId,
  onClose,
  onUpdated,
}: {
  incidentId: string;
  onClose: () => void;
  onUpdated?: () => Promise<void> | void;
}) {
  const [data, setData] = useState<DetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [linkGrievanceId, setLinkGrievanceId] = useState("");
  const [actionNote, setActionNote] = useState("");
  const [busy, setBusy] = useState(false);

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/incidents/${encodeURIComponent(incidentId)}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to load incident intelligence.");
      setData(json as DetailPayload);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load incident intelligence.");
    } finally {
      setLoading(false);
    }
  }, [incidentId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleManualAction = async (
    action: "LINK_TO_INCIDENT" | "SEPARATE_FROM_INCIDENT",
    grievanceId: string
  ) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/incidents", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          grievanceId: grievanceId.trim().toUpperCase(),
          incidentId,
          note: actionNote.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Action failed.");
      setLinkGrievanceId("");
      setActionNote("");
      await Promise.all([loadDetail(), onUpdated?.()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Action failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-[#E7DDD1] bg-[#FFFCF7] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between bg-[#C65325] px-6 py-4 text-white">
          <div>
            <div className="font-mono text-xs opacity-90">{incidentId}</div>
            <h2 className="font-serif text-lg font-bold">
              {data?.incident.title ?? "Incident Intelligence"}
            </h2>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 hover:bg-white/20">
            <X className="h-5 w-5" />
          </button>
        </div>

        {loading ? (
          <div className="p-10 text-center text-xs text-[#6E655D]">
            <Loader2 className="mx-auto h-6 w-6 animate-spin text-[#C65325] mb-2" />
            Loading linked complaints, map coordinates, photographs, and audit history...
          </div>
        ) : error && !data ? (
          <div className="p-6 text-sm text-red-700">{error}</div>
        ) : (
          data && (
            <div className="p-6 space-y-5">
              {error && (
                <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800">
                  {error}
                </div>
              )}

              {/* Metadata Overview */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                <div className="rounded-xl border border-[#E7DDD1] bg-white p-3">
                  <div className="text-[#6E655D]">Linked Complaints &amp; Citizens</div>
                  <div className="mt-1 flex items-center gap-1.5 font-bold text-base text-[#25221F]">
                    <Users className="h-4 w-4 text-[#C65325]" />
                    {data.incident.complaint_count} ({data.incident.distinctCitizenCount} citizens)
                  </div>
                </div>
                <div className="rounded-xl border border-[#E7DDD1] bg-white p-3">
                  <div className="text-[#6E655D]">Department</div>
                  <div className="mt-1 flex items-center gap-1.5 font-bold text-[#25221F]">
                    <Building2 className="h-4 w-4 text-[#C65325]" />
                    {data.incident.department_name}
                  </div>
                </div>
                <div className="rounded-xl border border-[#E7DDD1] bg-white p-3">
                  <div className="text-[#6E655D]">Location</div>
                  <div className="mt-1 flex items-center gap-1.5 font-bold text-[#25221F]">
                    <MapPin className="h-4 w-4 text-[#C65325]" />
                    {data.incident.locality}, {data.incident.taluka}
                  </div>
                </div>
                <div className="rounded-xl border border-[#E7DDD1] bg-white p-3">
                  <div className="text-[#6E655D]">Reported Window</div>
                  <div className="mt-1 font-semibold text-[#25221F]">
                    {data.incident.firstReportedAt.slice(0, 10)} → {data.incident.latestReportedAt.slice(0, 10)}
                  </div>
                  <div className="mt-1 flex items-center gap-1.5">
                    <PriorityBadge priority={data.incident.priority} />
                    <StatusBadge status={data.incident.status} />
                  </div>
                </div>
              </div>

              {/* Incident Map (when coordinates exist) */}
              {data.mapPoints.length > 0 && (
                <div className="rounded-xl border border-[#E7DDD1] bg-white p-4 space-y-2">
                  <h3 className="text-xs font-bold text-[#25221F]">
                    Clustered Incident Map ({data.mapPoints.length} geo-tagged reports)
                  </h3>
                  <IncidentClusterMap points={data.mapPoints} />
                </div>
              )}

              {/* Related Photographs */}
              {data.photos.length > 0 && (
                <div className="rounded-xl border border-[#E7DDD1] bg-white p-4 space-y-2">
                  <h3 className="flex items-center gap-1.5 text-xs font-bold text-[#25221F]">
                    <Camera className="h-4 w-4 text-[#C65325]" />
                    Related Work &amp; Complaint Photographs ({data.photos.length})
                  </h3>
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {data.photos.map((p) => (
                      <div key={p.photo_id} className="rounded-lg border border-[#E7DDD1] overflow-hidden bg-[#FAF5EE]">
                        <img src={p.url} alt={p.original_name} className="h-20 w-full object-cover" />
                        <div className="p-1 text-[10px] font-mono truncate text-[#5A534D]">
                          {p.grievance_id} ({p.category})
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Officer Manual Link Control */}
              <div className="rounded-xl border border-[#E7DDD1] bg-white p-4 space-y-2.5">
                <div className="text-xs font-bold text-[#25221F]">
                  Officer Grouping Controls — Link Grievance to {incidentId}
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    placeholder="Grievance ID (e.g. GRV-00856)"
                    value={linkGrievanceId}
                    onChange={(e) => setLinkGrievanceId(e.target.value)}
                    className="rounded-lg border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    placeholder="Audit reason (optional)"
                    value={actionNote}
                    onChange={(e) => setActionNote(e.target.value)}
                    className="flex-1 min-w-[200px] rounded-lg border border-[#DFD2C3] bg-[#FFFCF7] px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy || !linkGrievanceId.trim()}
                    onClick={() => void handleManualAction("LINK_TO_INCIDENT", linkGrievanceId)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#C65325] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#AE451C] disabled:opacity-50"
                  >
                    <Link2 className="h-3.5 w-3.5" /> Link to Incident
                  </button>
                </div>
              </div>

              {/* Linked Complaints List with Separate Control */}
              <div className="rounded-xl border border-[#E7DDD1] bg-white p-4 space-y-2.5">
                <h3 className="text-xs font-bold text-[#25221F]">
                  Linked Grievances ({data.members.length}) — Individual IDs &amp; Records Preserved
                </h3>
                <div className="divide-y divide-[#F0E8DE] max-h-64 overflow-y-auto">
                  {data.members.map((m) => (
                    <div key={m.grievance_id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-[#C65325]">{m.grievance_id}</span>
                          <StatusBadge status={m.status} />
                          <span className="text-[11px] text-[#6E655D]">
                            {m.submission_date} &bull; {m.citizen_name} ({m.locality})
                          </span>
                        </div>
                        <p className="text-[#25221F] mt-1 line-clamp-2">{m.complaint_text}</p>
                      </div>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleManualAction("SEPARATE_FROM_INCIDENT", m.grievance_id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-800 hover:bg-rose-100 disabled:opacity-50"
                      >
                        <Split className="h-3 w-3" /> Separate
                      </button>
                    </div>
                  ))}
                </div>
              </div>

              {/* Incident Audit History */}
              <div className="rounded-xl border border-[#E7DDD1] bg-white p-4 space-y-2">
                <h3 className="flex items-center gap-1.5 text-xs font-bold text-[#25221F]">
                  <History className="h-4 w-4 text-[#C65325]" />
                  Incident Grouping History ({data.history.length})
                </h3>
                {data.history.length === 0 ? (
                  <p className="text-xs text-[#6E655D]">No manual grouping changes recorded yet.</p>
                ) : (
                  <div className="space-y-1.5 text-xs">
                    {data.history.map((h) => (
                      <div key={h.audit_id} className="rounded-lg bg-[#FAF5EE] px-3 py-2">
                        <span className="font-mono font-semibold text-[#C65325]">{h.grievance_id}</span>{" "}
                        &bull; <strong>{h.action}</strong> by {h.actor_name} ({h.actor_role}) — {h.reason}
                        <span className="block text-[10px] text-[#6E655D]">{new Date(h.created_at).toLocaleString()}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )
        )}
      </div>
    </div>
  );
}
