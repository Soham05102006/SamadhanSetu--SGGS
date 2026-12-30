"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bot, Download, History, Info, UserCheck } from "lucide-react";
import type { PolicyTimelineResult } from "@/lib/policy-engine/policy-timeline";

interface ExplainabilityTimelineTabProps {
  showToast: (type: "ok" | "err", msg: string) => void;
}

export function ExplainabilityTimelineTab({ showToast }: ExplainabilityTimelineTabProps) {
  const [versionFilter, setVersionFilter] = useState("");
  const [actorFilter, setActorFilter] = useState("");
  const [eventTypeFilter, setEventTypeFilter] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [timeline, setTimeline] = useState<PolicyTimelineResult | null>(null);

  const loadTimeline = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ timeline: "1" });
      if (versionFilter.trim()) qs.set("versionId", versionFilter.trim());
      if (actorFilter.trim()) qs.set("actor", actorFilter.trim());
      if (eventTypeFilter.trim()) qs.set("eventType", eventTypeFilter.trim());
      const res = await fetch(`/api/admin/policies?${qs.toString()}`, { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error || "Unable to load policy timeline.");
        return;
      }
      setTimeline(data);
    } catch {
      showToast("err", "Network error loading policy timeline.");
    } finally {
      setLoading(false);
    }
  }, [actorFilter, eventTypeFilter, showToast, versionFilter]);

  useEffect(() => {
    void loadTimeline();
  }, [loadTimeline]);

  const csvUrl = `/api/admin/policies?timeline=1&export=csv&versionId=${encodeURIComponent(versionFilter.trim())}&actor=${encodeURIComponent(actorFilter.trim())}&eventType=${encodeURIComponent(eventTypeFilter.trim())}`;

  return (
    <div className="space-y-4 text-xs">
      <section className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-[#142B4A] flex items-center gap-1.5">
              <History className="w-4 h-4 text-[#2563EB]" />
              Policy Explainability Timeline (Immutable Audit History)
            </h3>
            <p className="text-[11px] text-[#64748B]">
              Distinguishes automated SYSTEM events from human ADMIN actions. Never fabricates missing historical records.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <a
              href={csvUrl}
              className="h-8 px-3 rounded border border-slate-200 bg-white hover:bg-slate-50 font-semibold inline-flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              Export CSV
            </a>
            <button
              type="button"
              onClick={() => window.print()}
              className="h-8 px-3 rounded border border-slate-200 bg-white hover:bg-slate-50 font-semibold cursor-pointer"
            >
              Print Audit
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            value={versionFilter}
            onChange={(e) => setVersionFilter(e.target.value)}
            placeholder="Filter Version (e.g. V4)"
            className="h-8 px-2.5 rounded border border-slate-200 bg-[#F8FAFC]"
          />
          <input
            type="text"
            value={actorFilter}
            onChange={(e) => setActorFilter(e.target.value)}
            placeholder="Filter Actor"
            className="h-8 px-2.5 rounded border border-slate-200 bg-[#F8FAFC]"
          />
          <input
            type="text"
            value={eventTypeFilter}
            onChange={(e) => setEventTypeFilter(e.target.value)}
            placeholder="Event Type (e.g. ACTIVATE)"
            className="h-8 px-2.5 rounded border border-slate-200 bg-[#F8FAFC]"
          />
          <button
            type="button"
            disabled={loading}
            onClick={() => void loadTimeline()}
            className="h-8 px-3 rounded bg-[#142B4A] text-white font-semibold cursor-pointer"
          >
            {loading ? "Loading..." : "Apply Filters"}
          </button>
        </div>
      </section>

      {timeline && timeline.missingHistoryNotes.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-[11px] text-amber-950 space-y-1">
          <div className="font-bold flex items-center gap-1.5">
            <Info className="w-3.5 h-3.5" />
            Missing Historical Records Disclosure
          </div>
          <ul className="list-disc pl-4">
            {timeline.missingHistoryNotes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        </div>
      )}

      <section className="rounded-lg border border-slate-200 bg-white p-4">
        {!timeline || timeline.events.length === 0 ? (
          <div className="text-center text-[#64748B] py-6">No matching audit events found.</div>
        ) : (
          <div className="relative pl-6 border-l-2 border-slate-200 space-y-4">
            {timeline.events.map((ev) => {
              const isExpanded = expandedId === ev.eventId;
              return (
                <div key={ev.eventId} className="relative">
                  <span
                    className={`absolute -left-[31px] top-1 w-5 h-5 rounded-full flex items-center justify-center border ${
                      ev.source === "SYSTEM"
                        ? "bg-indigo-50 border-indigo-300 text-indigo-700"
                        : "bg-emerald-50 border-emerald-300 text-emerald-700"
                    }`}
                  >
                    {ev.source === "SYSTEM" ? <Bot className="w-3 h-3" /> : <UserCheck className="w-3 h-3" />}
                  </span>
                  <div className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            ev.source === "SYSTEM"
                              ? "bg-indigo-100 text-indigo-900"
                              : "bg-emerald-100 text-emerald-900"
                          }`}
                        >
                          {ev.source}
                        </span>
                        <span className="font-mono font-bold text-[#142B4A]">{ev.eventType}</span>
                        <span className="font-mono text-[11px] text-[#D9561F]">{ev.versionId}</span>
                      </div>
                      <span className="text-[11px] text-[#64748B]">
                        {ev.actorName} • {new Date(ev.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-[#172033]">{ev.summary}</p>
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : ev.eventId)}
                      className="text-[11px] font-semibold text-[#2563EB] hover:underline cursor-pointer"
                    >
                      {isExpanded ? "Hide details" : "Inspect event details"}
                    </button>
                    {isExpanded && (
                      <pre className="mt-1 rounded bg-white border border-slate-200 p-2 text-[10px] overflow-x-auto">
                        {JSON.stringify(ev.details, null, 2)}
                      </pre>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
