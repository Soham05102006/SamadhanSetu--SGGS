"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw, Mail, Phone, MessageSquare, ShieldAlert, CheckCircle2, Users } from "lucide-react";
import { PushNotificationToggle } from "@/components/shared/PushNotificationToggle";

interface DistributionPayload {
  summary: {
    totalAssigned: number;
    unassigned: number;
    overdue: number;
    escalated: number;
  };
  officerWorkload: Array<{
    user_id: string;
    full_name: string;
    department_name: string;
    account_status: string;
    pending_count: number;
    in_progress_count: number;
    resolved_count: number;
    overdue_count: number;
  }>;
  departmentWorkload: Array<{
    department_id: string;
    department_name: string;
    total_cases: number;
    assigned_cases: number;
    unassigned_cases: number;
    overdue_cases: number;
    active_officers: number;
  }>;
  recentReassignments: Array<{
    reassignment_id: string;
    grievance_id: string;
    from_user_id: string | null;
    to_user_id: string;
    reason: string | null;
    assigned_by: string | null;
    created_at: string;
  }>;
}

interface TelecomPayload {
  providerStatus: {
    smsConfigured: boolean;
    voiceConfigured: boolean;
    smsProvider: string;
    voiceProvider: string;
    detail: string;
  };
  stats: {
    smsTotal: number;
    smsSuccess: number;
    smsFailed: number;
    callsTotal: number;
    callsSuccess: number;
    callsFailed: number;
  };
  logs: Array<{
    log_id: string;
    channel: string;
    provider: string;
    recipient_phone: string;
    event_type: string;
    status: string;
    failure_reason: string | null;
    created_at: string;
  }>;
}

export function DistributionAndAlertsPanel() {
  const [dist, setDist] = useState<DistributionPayload | null>(null);
  const [telecom, setTelecom] = useState<TelecomPayload | null>(null);
  const [smtpStatus, setSmtpStatus] = useState<{
    smtpConfigured?: boolean;
    brevoConfigured?: boolean;
    resendConfigured?: boolean;
    smtpVerified?: boolean;
    verifyError?: string | null;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionMsg, setActionMsg] = useState<string | null>(null);
  const [testEmail, setTestEmail] = useState("");
  const [running, setRunning] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, tRes, sRes] = await Promise.all([
        fetch("/api/admin/distribution", { cache: "no-store" }),
        fetch("/api/admin/telecom", { cache: "no-store" }),
        fetch("/api/admin/notifications/verify", { cache: "no-store" }),
      ]);
      if (dRes.ok) setDist(await dRes.json());
      if (tRes.ok) setTelecom(await tRes.json());
      if (sRes.ok) setSmtpStatus(await sRes.json());
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const runEscalations = async () => {
    setRunning(true);
    setActionMsg(null);
    try {
      const res = await fetch("/api/admin/distribution", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "RUN_ESCALATIONS" }),
      });
      const json = await res.json();
      setActionMsg(`Escalation scan complete: ${json.escalatedCount ?? 0} of ${json.scanned ?? 0} overdue case(s) escalated.`);
      await loadAll();
    } finally {
      setRunning(false);
    }
  };

  const sendSlaReminders = async () => {
    setRunning(true);
    setActionMsg(null);
    try {
      const res = await fetch("/api/admin/notifications/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "SEND_SLA_REMINDERS" }),
      });
      const json = await res.json();
      setActionMsg(`Queued ${json.queued ?? 0} SLA reminder email(s) out of ${json.scanned ?? 0} approaching case(s).`);
    } finally {
      setRunning(false);
    }
  };

  const sendTestEmail = async () => {
    if (!testEmail.trim()) return;
    setRunning(true);
    setActionMsg(null);
    try {
      const res = await fetch("/api/admin/notifications/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "TEST_EMAIL", to: testEmail.trim() }),
      });
      const json = await res.json();
      setActionMsg(res.ok ? `Test email sent (${json.messageId}).` : `Test email failed: ${json.error}`);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-[#142B4A]">Distribution, Escalations & Alerts Command</h2>
          <p className="text-xs text-[#64748B]">
            Live workload balancing, SLA escalation history, SMTP/SMS/Voice provider status, and browser push alerts.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={running}
            onClick={runEscalations}
            className="h-8 px-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            Run SLA Escalations
          </button>
          <button
            type="button"
            disabled={running}
            onClick={sendSlaReminders}
            className="h-8 px-3 rounded-lg bg-[#142B4A] hover:bg-[#1E3A5F] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
          >
            Queue SLA Reminders
          </button>
          <button
            type="button"
            onClick={loadAll}
            className="h-8 px-3 rounded-lg border border-slate-200 bg-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>
      </div>

      {actionMsg && (
        <div className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-900 font-medium">
          {actionMsg}
        </div>
      )}

      {/* Push Notifications Toggle */}
      <PushNotificationToggle />

      {/* KPI Cards */}
      {dist && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-white rounded-lg border border-slate-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-[#64748B]">Assigned Complaints</div>
            <div className="text-2xl font-bold text-[#142B4A] mt-1 tabular-nums">{dist.summary.totalAssigned}</div>
          </div>
          <div className="bg-white rounded-lg border border-amber-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-amber-800">Unassigned Open</div>
            <div className="text-2xl font-bold text-amber-700 mt-1 tabular-nums">{dist.summary.unassigned}</div>
          </div>
          <div className="bg-white rounded-lg border border-red-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-red-800">Overdue (SLA Missed)</div>
            <div className="text-2xl font-bold text-red-700 mt-1 tabular-nums">{dist.summary.overdue}</div>
          </div>
          <div className="bg-white rounded-lg border border-purple-200 p-4">
            <div className="text-[11px] font-semibold uppercase text-purple-800">Escalated Cases</div>
            <div className="text-2xl font-bold text-purple-700 mt-1 tabular-nums">{dist.summary.escalated}</div>
          </div>
        </div>
      )}

      {/* Email & Telecom Provider Status */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-lg border border-slate-200 p-4 space-y-3 text-xs">
          <div className="flex items-center gap-2 font-bold text-[#142B4A]">
            <Mail className="w-4 h-4" /> Email Transport Verification
          </div>
          <div className="flex flex-wrap gap-2">
            <span className={`px-2 py-0.5 rounded-full font-semibold ${smtpStatus?.smtpConfigured ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-slate-100 text-slate-600 border border-slate-200"}`}>
              SMTP: {smtpStatus?.smtpConfigured ? (smtpStatus.smtpVerified ? "Verified" : "Configured (Verify Failed)") : "Not Configured"}
            </span>
            <span className={`px-2 py-0.5 rounded-full font-semibold ${smtpStatus?.brevoConfigured ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-slate-100 text-slate-600 border border-slate-200"}`}>
              Brevo API: {smtpStatus?.brevoConfigured ? "Ready" : "Not Configured"}
            </span>
            <span className={`px-2 py-0.5 rounded-full font-semibold ${smtpStatus?.resendConfigured ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-slate-100 text-slate-600 border border-slate-200"}`}>
              Resend API: {smtpStatus?.resendConfigured ? "Ready" : "Not Configured"}
            </span>
          </div>
          {smtpStatus?.verifyError && (
            <div className="text-[11px] text-red-700">{smtpStatus.verifyError}</div>
          )}
          <div className="flex gap-2">
            <input
              type="email"
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
              placeholder="recipient@example.com"
              className="flex-1 h-8 px-2.5 rounded-lg border border-slate-200 bg-[#F8FAFC]"
            />
            <button
              type="button"
              disabled={running || !testEmail.trim()}
              onClick={sendTestEmail}
              className="h-8 px-3 rounded-lg bg-[#142B4A] text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              Send Test
            </button>
          </div>
        </div>

        <div className="bg-white rounded-lg border border-slate-200 p-4 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-2 font-bold text-[#142B4A]">
              <Phone className="w-4 h-4" /> SMS & Automated Voice Status
            </span>
            <span className={`px-2 py-0.5 rounded-full font-semibold text-[10px] ${telecom?.providerStatus.smsConfigured ? "bg-emerald-50 text-emerald-800 border border-emerald-200" : "bg-amber-50 text-amber-800 border border-amber-200"}`}>
              {telecom?.providerStatus.smsProvider || "NOT_CONFIGURED"}
            </span>
          </div>
          <p className="text-[11px] text-[#64748B]">{telecom?.providerStatus.detail}</p>
          {telecom && (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded border border-slate-200 p-2 bg-[#F8FAFC]">
                <div className="flex items-center gap-1 text-[10px] font-semibold text-[#64748B]">
                  <MessageSquare className="w-3 h-3" /> SMS Sent / OK / Failed
                </div>
                <div className="font-bold text-[#142B4A] mt-0.5 tabular-nums">
                  {telecom.stats.smsTotal} / {telecom.stats.smsSuccess} / {telecom.stats.smsFailed}
                </div>
              </div>
              <div className="rounded border border-slate-200 p-2 bg-[#F8FAFC]">
                <div className="flex items-center gap-1 text-[10px] font-semibold text-[#64748B]">
                  <ShieldAlert className="w-3 h-3" /> Calls Total / OK / Failed
                </div>
                <div className="font-bold text-[#142B4A] mt-0.5 tabular-nums">
                  {telecom.stats.callsTotal} / {telecom.stats.callsSuccess} / {telecom.stats.callsFailed}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Officer Workload Table */}
      {dist && (
        <div className="bg-white rounded-lg border border-slate-200 p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-bold text-[#142B4A]">
            <Users className="w-4 h-4" /> Officer-Wise Workload ({dist.officerWorkload.length})
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[#64748B]">
                <tr>
                  <th className="py-2 pr-3">Officer</th>
                  <th className="py-2 pr-3">Department</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3 text-right">Pending</th>
                  <th className="py-2 pr-3 text-right">In Progress</th>
                  <th className="py-2 pr-3 text-right">Resolved</th>
                  <th className="py-2 text-right">Overdue</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {dist.officerWorkload.map((o) => (
                  <tr key={`${o.user_id}-${o.department_name}`}>
                    <td className="py-2 pr-3 font-semibold text-[#0F172A]">{o.full_name}</td>
                    <td className="py-2 pr-3 text-[#475569]">{o.department_name}</td>
                    <td className="py-2 pr-3">
                      <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${o.account_status === "ACTIVE" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                        <CheckCircle2 className="w-3 h-3" /> {o.account_status}
                      </span>
                    </td>
                    <td className="py-2 pr-3 text-right tabular-nums font-semibold">{o.pending_count}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{o.in_progress_count}</td>
                    <td className="py-2 pr-3 text-right tabular-nums text-emerald-700">{o.resolved_count}</td>
                    <td className="py-2 text-right tabular-nums text-red-700 font-semibold">{o.overdue_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
