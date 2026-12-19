"use client";

import React, { useState } from "react";
import { Globe, Laptop, Loader2, LogOut, MonitorCheck, Smartphone } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import type { StaffProfileSessionRecord } from "@/lib/types";

interface ActiveSessionsCardProps {
  sessions: StaffProfileSessionRecord[];
  readOnly?: boolean;
  labels: {
    sessionsTitle: string;
    sessionsSubtitle: string;
    currentSessionBadge: string;
    signOutOthers: string;
    revokeSession: string;
    noOtherSessions: string;
  };
  onRevokeOne: (sessionId: string) => Promise<void>;
  onRevokeAllOthers: () => Promise<void>;
}

function getDeviceIcon(deviceLabel: string) {
  if (/Android|iOS|iPhone|iPad/i.test(deviceLabel)) return Smartphone;
  if (/Windows|macOS|Linux|Desktop/i.test(deviceLabel)) return Laptop;
  return Globe;
}

export function ActiveSessionsCard({
  sessions,
  readOnly = false,
  labels,
  onRevokeOne,
  onRevokeAllOthers,
}: ActiveSessionsCardProps) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmOthersOpen, setConfirmOthersOpen] = useState(false);

  const otherSessionsCount = sessions.filter((s) => !s.is_current).length;

  async function handleRevokeSingle(sessionId: string) {
    if (readOnly || busyId) return;
    setBusyId(sessionId);
    try {
      await onRevokeOne(sessionId);
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmRevokeOthers() {
    if (readOnly || busyId) return;
    setBusyId("ALL_OTHERS");
    try {
      await onRevokeAllOthers();
    } finally {
      setBusyId(null);
      setConfirmOthersOpen(false);
    }
  }

  return (
    <section
      aria-label={labels.sessionsTitle}
      className="bg-white rounded-xl border border-[#E2E8F0] p-5 sm:p-6 shadow-[0_1px_2px_rgba(20,43,73,0.04)] space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E8F0] pb-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#142B49] flex items-center justify-center shrink-0">
            <MonitorCheck className="w-4 h-4 text-[#2563EB]" aria-hidden="true" />
          </div>
          <div>
            <h2 className="font-heading text-base font-bold text-[#172B4D]">
              {labels.sessionsTitle} ({sessions.length})
            </h2>
            <p className="text-xs text-[#64748B] mt-0.5">{labels.sessionsSubtitle}</p>
          </div>
        </div>

        {!readOnly && otherSessionsCount > 0 && (
          <button
            type="button"
            onClick={() => setConfirmOthersOpen(true)}
            disabled={busyId !== null}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg bg-red-50 hover:bg-red-100 text-[#DC2626] border border-red-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
          >
            {busyId === "ALL_OTHERS" ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>{labels.signOutOthers}</span>
          </button>
        )}
      </div>

      {sessions.length === 0 ? (
        <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] p-4 text-xs text-[#64748B]">
          No tracked browser sessions recorded yet for this session. Switch or sign in via the Login Gateway to register a tracked browser session.
        </div>
      ) : (
        <div className="divide-y divide-[#E2E8F0] border border-[#E2E8F0] rounded-xl overflow-hidden">
          {sessions.map((s) => {
            const Icon = getDeviceIcon(s.device_label);
            const isBusy = busyId === s.session_id;
            return (
              <div
                key={s.session_id}
                className="p-4 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div
                    className={`w-9 h-9 rounded-lg border flex items-center justify-center shrink-0 ${
                      s.is_current
                        ? "bg-[#F0FDFA] border-teal-200 text-[#0D9488]"
                        : "bg-[#F8FAFC] border-[#E2E8F0] text-[#64748B]"
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs sm:text-sm font-semibold text-[#172B4D]">
                        {s.browser_label} • {s.device_label}
                      </span>
                      {s.is_current && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-[#059669] border border-emerald-200 text-[10px] font-semibold">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#059669]" />
                          {labels.currentSessionBadge}
                        </span>
                      )}
                      <span className="font-mono text-[10px] text-[#64748B]">
                        {s.session_id}
                      </span>
                    </div>
                    <div className="text-[11px] text-[#64748B] flex flex-wrap gap-x-4 gap-y-1">
                      <span>Origin: {s.ip_hint}</span>
                      <span>
                        Signed in: {new Date(s.created_at).toLocaleString()}
                      </span>
                      <span>
                        Last active: {new Date(s.last_active_at).toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>

                {!s.is_current && !readOnly && (
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={() => handleRevokeSingle(s.session_id)}
                    className="h-8 shrink-0 inline-flex items-center gap-1.5 px-3 rounded-lg bg-[#F8FAFC] hover:bg-red-50 text-[#172B4D] hover:text-[#DC2626] border border-[#E2E8F0] hover:border-red-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>{labels.revokeSession}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}

      {sessions.length === 1 && sessions[0]?.is_current && (
        <p className="text-xs text-[#64748B]">{labels.noOtherSessions}</p>
      )}

      <ConfirmDialog
        open={confirmOthersOpen}
        title="Sign out from all other sessions?"
        description={`This will immediately revoke ${otherSessionsCount} other active session(s) for your account. Your current session will remain signed in.`}
        confirmLabel={labels.signOutOthers}
        tone="danger"
        busy={busyId === "ALL_OTHERS"}
        onCancel={() => setConfirmOthersOpen(false)}
        onConfirm={handleConfirmRevokeOthers}
      />
    </section>
  );
}
