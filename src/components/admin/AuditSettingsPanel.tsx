"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  ChevronLeft,
  ChevronRight,
  Lock,
  RefreshCw,
  Save,
  Settings,
  Shield,
  ShieldAlert,
} from "lucide-react";
import { AdminProfilePanel } from "@/components/AdminProfilePanel";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useAdminContext } from "@/components/admin/AdminContext";
import { EmptyStateCard } from "@/components/ui/DesignSystem";
import type { RolePermissionRecord, SystemSettingRecord } from "@/lib/types";

export function AuditSettingsPanel() {
  const { session, setSession, setLang, showToast } = useAdminContext();
  const [tab, setTab] = useState<"activity" | "system" | "security" | "settings">("activity");

  // Log query state
  const [logsLoading, setLogsLoading] = useState(true);
  const [logsError, setLogsError] = useState<string | null>(null);
  const [logItems, setLogItems] = useState<Record<string, unknown>[]>([]);
  const [logTotal, setLogTotal] = useState(0);
  const [page, setPage] = useState(1);
  const pageSize = 15;

  const [searchQ, setSearchQ] = useState("");
  const [actorFilter, setActorFilter] = useState("");
  const [moduleFilter, setModuleFilter] = useState("ALL");
  const [actionFilter, setActionFilter] = useState("ALL");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  // Settings & RBAC state
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settings, setSettings] = useState<SystemSettingRecord[]>([]);
  const [permissions, setPermissions] = useState<RolePermissionRecord[]>([]);
  const [editedSettings, setEditedSettings] = useState<Record<string, string>>({});
  const [editedPermissions, setEditedPermissions] = useState<Record<string, boolean>>({});
  const [savingSettings, setSavingSettings] = useState(false);
  const [confirmSaveOpen, setConfirmSaveOpen] = useState(false);

  const loadLogs = useCallback(async () => {
    if (tab === "settings" || session?.role !== "ADMIN") return;
    setLogsLoading(true);
    setLogsError(null);
    try {
      const kind =
        tab === "activity" ? "audit" : tab === "security" ? "security" : "system_audit";
      const params = new URLSearchParams({
        kind,
        page: String(page),
        pageSize: String(pageSize),
      });
      if (searchQ.trim()) params.set("q", searchQ.trim());
      if (actorFilter.trim()) params.set("actor", actorFilter.trim());
      if (moduleFilter !== "ALL") params.set("module", moduleFilter);
      if (actionFilter !== "ALL") params.set("action", actionFilter);
      if (dateFrom) params.set("dateFrom", dateFrom);
      if (dateTo) params.set("dateTo", dateTo);

      const res = await fetch(`/api/admin/operations?${params.toString()}`);
      const json = await res.json();
      if (!res.ok) {
        setLogsError(json.error || "Unable to load audit logs.");
      } else {
        setLogItems(json.items ?? []);
        setLogTotal(Number(json.total ?? 0));
      }
    } catch {
      setLogsError("Network error loading audit logs.");
    } finally {
      setLogsLoading(false);
    }
  }, [tab, page, searchQ, actorFilter, moduleFilter, actionFilter, dateFrom, dateTo, session?.role]);

  const loadSettings = useCallback(async () => {
    if (session?.role !== "ADMIN") return;
    setSettingsLoading(true);
    try {
      const res = await fetch("/api/admin/settings");
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Unable to load system settings.");
      } else {
        setSettings(json.settings ?? []);
        setPermissions(json.permissions ?? []);
        setEditedSettings({});
        setEditedPermissions({});
      }
    } catch {
      showToast("err", "Network error loading settings.");
    } finally {
      setSettingsLoading(false);
    }
  }, [session?.role, showToast]);

  useEffect(() => {
    if (tab !== "settings") {
      void loadLogs();
    } else {
      void loadSettings();
    }
  }, [tab, loadLogs, loadSettings]);

  const hasPendingChanges =
    Object.keys(editedSettings).length > 0 || Object.keys(editedPermissions).length > 0;

  async function commitSettingsChanges() {
    setSavingSettings(true);
    try {
      const payload = {
        settings: Object.entries(editedSettings).map(([setting_key, setting_value]) => ({
          setting_key,
          setting_value,
        })),
        permissions: Object.entries(editedPermissions).map(([key, allowed]) => {
          const [role, permission_key] = key.split("::");
          return { role, permission_key, allowed };
        }),
      };
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        showToast("err", json.error || "Failed to update settings.");
      } else {
        setSettings(json.settings ?? []);
        setPermissions(json.permissions ?? []);
        setEditedSettings({});
        setEditedPermissions({});
        showToast("ok", "System settings and role permissions saved (audited).");
      }
    } catch {
      showToast("err", "Network error saving settings.");
    } finally {
      setSavingSettings(false);
      setConfirmSaveOpen(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(logTotal / pageSize));

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-[#142B4A] flex items-center gap-2">
            <Settings className="w-5 h-5 text-[#2563EB]" />
            Audit Logs &amp; System Settings
          </h1>
          <p className="text-xs text-[#64748B] mt-1">
            Inspect tamper-evident workflow logs, login/security events, system settings, and RBAC permission matrices.
          </p>
        </div>
        <button
          type="button"
          onClick={() => (tab === "settings" ? void loadSettings() : void loadLogs())}
          className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg border border-[#CBD5E1] bg-white hover:bg-[#F8FAFC] text-xs font-semibold text-[#142B4A] cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${logsLoading || settingsLoading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {/* Immutability Notice */}
      <div className="rounded-lg bg-[#F0FDFA] border border-teal-200 px-4 py-3 text-xs text-[#142B4A] flex items-center gap-2">
        <Lock className="w-4 h-4 shrink-0 text-[#0D9488]" />
        <span>
          <strong>Append-Only Audit Protection:</strong> All case workflow and system audit trails are immutable (<code className="font-mono font-semibold text-[#142B4A]">DELETE</code>, <code className="font-mono font-semibold text-[#142B4A]">PATCH</code>, and <code className="font-mono font-semibold text-[#142B4A]">PUT</code> mutations are enforced as rejected at the API layer with HTTP 405).
        </span>
      </div>

      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ["activity", "Complaint Workflow Audit", Activity],
            ["system", "System & Config Audit", Shield],
            ["security", "Login & Security Events", ShieldAlert],
            ["settings", "Settings, Preferences & Role Permissions", Settings],
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => {
              setTab(id);
              setPage(1);
            }}
            className={`h-9 inline-flex items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold cursor-pointer ${
              tab === id
                ? "bg-[#142B4A] text-white"
                : "bg-white text-[#142B4A] border border-[#E2E8F0] hover:bg-[#F8FAFC]"
            }`}
          >
            <Icon className="w-3.5 h-3.5" />
            {label}
          </button>
        ))}
      </div>

      {tab !== "settings" && (
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-4">
          {/* Filters */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 text-xs">
            <input
              type="search"
              value={searchQ}
              onChange={(e) => {
                setSearchQ(e.target.value);
                setPage(1);
              }}
              placeholder="Search ID, target, reason..."
              className="h-9 px-3 rounded-lg border border-[#CBD5E1] lg:col-span-2"
            />
            <input
              type="text"
              value={actorFilter}
              onChange={(e) => {
                setActorFilter(e.target.value);
                setPage(1);
              }}
              placeholder="Filter by user/actor..."
              className="h-9 px-3 rounded-lg border border-[#CBD5E1]"
            />
            {tab !== "activity" ? (
              <select
                value={moduleFilter}
                onChange={(e) => {
                  setModuleFilter(e.target.value);
                  setPage(1);
                }}
                className="h-9 px-2.5 rounded-lg border border-[#CBD5E1] bg-white"
              >
                <option value="ALL">All Modules</option>
                <option value="SECURITY_AUTH">SECURITY_AUTH</option>
                <option value="SYSTEM_SETTINGS">SYSTEM_SETTINGS</option>
                <option value="ROLE_PERMISSIONS">ROLE_PERMISSIONS</option>
                <option value="OFFICER_ACCOUNTS">OFFICER_ACCOUNTS</option>
                <option value="DEPARTMENTS_SLA">DEPARTMENTS_SLA</option>
                <option value="LEAVE_REASSIGNMENT">LEAVE_REASSIGNMENT</option>
                <option value="COMMUNICATION_CENTER">COMMUNICATION_CENTER</option>
                <option value="REPORTS_EXPORT">REPORTS_EXPORT</option>
                <option value="USER_MODERATION">USER_MODERATION</option>
                <option value="PORTAL_SUPERVISION">PORTAL_SUPERVISION</option>
              </select>
            ) : (
              <input
                type="text"
                value={actionFilter === "ALL" ? "" : actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value.trim() || "ALL");
                  setPage(1);
                }}
                placeholder="Filter by exact action..."
                className="h-9 px-3 rounded-lg border border-[#CBD5E1]"
              />
            )}
            <input
              type="date"
              aria-label="Filter from date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="h-9 px-2.5 rounded-lg border border-[#CBD5E1]"
            />
            <input
              type="date"
              aria-label="Filter to date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="h-9 px-2.5 rounded-lg border border-[#CBD5E1]"
            />
          </div>

          {logsError && (
            <div className="p-4 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-900">
              {logsError}
            </div>
          )}

          {logsLoading ? (
            <div className="h-44 rounded-lg bg-slate-100 animate-pulse" />
          ) : logItems.length === 0 ? (
            <EmptyStateCard
              icon={Activity}
              title="No audit events match filters"
              description="Try clearing date, user, or module filters."
            />
          ) : (
            <div className="overflow-x-auto border border-[#E2E8F0] rounded-md">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="p-3">Timestamp</th>
                    <th className="p-3">{tab === "activity" ? "Case ID" : "Module / Target"}</th>
                    <th className="p-3">Actor</th>
                    <th className="p-3">Action</th>
                    <th className="p-3">Explanation / Rationale</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {logItems.map((item) => (
                    <tr key={String(item.event_id)} className="hover:bg-[#F8FAFC]">
                      <td className="p-3 whitespace-nowrap text-[#64748B]">
                        {new Date(String(item.created_at)).toLocaleString("en-IN")}
                      </td>
                      <td className="p-3 font-mono font-semibold text-[#142B4A]">
                        {tab === "activity" ? (
                          String(item.grievance_id)
                        ) : (
                          <div>
                            <div>{String(item.module)}</div>
                            <div className="text-[10px] text-[#64748B]">{String(item.target_id)}</div>
                          </div>
                        )}
                      </td>
                      <td className="p-3">
                        <div className="font-semibold text-[#142B4A]">{String(item.actor_name)}</div>
                        <div className="text-[11px] text-[#64748B]">{String(item.actor_role)}</div>
                      </td>
                      <td className="p-3">
                        <span className="px-2 py-0.5 rounded bg-slate-100 text-[#142B4A] font-semibold">
                          {String(item.action)}
                        </span>
                      </td>
                      <td className="p-3 max-w-lg text-[#334155]">
                        {String(item.explanation ?? item.reason ?? "")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Pagination */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#64748B]">
            <span>
              Showing page {page} of {totalPages} ({logTotal} total events)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Prev
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="h-8 px-2.5 rounded-lg border border-[#E2E8F0] disabled:opacity-40 cursor-pointer inline-flex items-center gap-1"
              >
                Next <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === "settings" && (
        <div className="space-y-5">
          {/* Save bar */}
          <div className="bg-white rounded-lg border border-[#E2E8F0] p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#475569]">
              Changes to system settings, notification gateways, and role permissions are permanently written to the PostgreSQL audit log.
            </div>
            <button
              type="button"
              disabled={!hasPendingChanges || savingSettings}
              onClick={() => setConfirmSaveOpen(true)}
              className="h-9 inline-flex items-center gap-1.5 px-4 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              {savingSettings ? "Saving..." : "Save System Configuration"}
            </button>
          </div>

          {/* System Settings */}
          <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-4">
            <h2 className="text-sm font-bold text-[#142B4A]">Platform &amp; Notification Settings</h2>
            {settingsLoading ? (
              <div className="h-32 rounded-lg bg-slate-100 animate-pulse" />
            ) : (
              <div className="divide-y divide-[#F1F5F9] border border-[#E2E8F0] rounded-lg text-xs">
                {settings.map((s) => {
                  const val = editedSettings[s.setting_key] ?? s.setting_value;
                  const isLockedInvariant =
                    s.setting_key === "sensitive_requires_human_review" ||
                    s.setting_key === "audit_retention_policy";
                  const isBool = val === "true" || val === "false";
                  return (
                    <div
                      key={s.setting_key}
                      className="p-3.5 flex flex-wrap items-center justify-between gap-4 hover:bg-[#F8FAFC]"
                    >
                      <div className="space-y-0.5 max-w-xl">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold text-[#142B4A]">{s.setting_key}</span>
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-bold text-[#475569]">
                            {s.category}
                          </span>
                          {isLockedInvariant && (
                            <span className="px-2 py-0.5 rounded bg-amber-50 border border-amber-200 text-[10px] font-bold text-amber-800 inline-flex items-center gap-1">
                              <Lock className="w-2.5 h-2.5" /> Locked Safety Policy
                            </span>
                          )}
                        </div>
                        <p className="text-[#64748B]">{s.description}</p>
                      </div>

                      <div>
                        {isBool ? (
                          <select
                            aria-label={s.setting_key}
                            disabled={isLockedInvariant}
                            value={val}
                            onChange={(e) =>
                              setEditedSettings((prev) => ({ ...prev, [s.setting_key]: e.target.value }))
                            }
                            className="h-8 px-2.5 rounded-lg border border-[#CBD5E1] bg-white disabled:opacity-60"
                          >
                            <option value="true">Enabled (true)</option>
                            <option value="false">Disabled (false)</option>
                          </select>
                        ) : (
                          <input
                            type="text"
                            aria-label={s.setting_key}
                            disabled={isLockedInvariant}
                            value={val}
                            onChange={(e) =>
                              setEditedSettings((prev) => ({ ...prev, [s.setting_key]: e.target.value }))
                            }
                            className="h-8 px-2.5 rounded-lg border border-[#CBD5E1] min-w-[180px] disabled:opacity-60"
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Role Permissions Matrix */}
          <div className="bg-white rounded-lg border border-[#E2E8F0] p-5 shadow-sm space-y-4">
            <div>
              <h2 className="text-sm font-bold text-[#142B4A]">Role Permissions Policy Matrix</h2>
              <p className="text-xs text-[#64748B]">
                Manage configurable permissions per role. Locked safety invariants remain protected server-side.
              </p>
            </div>
            <div className="overflow-x-auto border border-[#E2E8F0] rounded-md">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#F8FAFC] text-[#64748B] border-b border-[#E2E8F0]">
                  <tr>
                    <th className="p-3">Role</th>
                    <th className="p-3">Permission Key</th>
                    <th className="p-3">Description</th>
                    <th className="p-3">Allowed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F1F5F9]">
                  {permissions.map((p) => {
                    const key = `${p.role}::${p.permission_key}`;
                    const checked = editedPermissions[key] ?? p.allowed;
                    return (
                      <tr key={key} className="hover:bg-[#F8FAFC]">
                        <td className="p-3 font-bold text-[#142B4A]">{p.role}</td>
                        <td className="p-3 font-mono text-[#334155]">
                          {p.permission_key}
                          {p.locked && (
                            <span className="ml-2 inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px]">
                              <Lock className="w-2.5 h-2.5" /> Locked
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-[#64748B]">{p.description}</td>
                        <td className="p-3">
                          <input
                            type="checkbox"
                            aria-label={`${p.role} ${p.permission_key}`}
                            disabled={p.locked}
                            checked={checked}
                            onChange={(e) =>
                              setEditedPermissions((prev) => ({
                                ...prev,
                                [key]: e.target.checked,
                              }))
                            }
                            className="w-4 h-4 accent-[#2563EB] cursor-pointer disabled:opacity-50"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Admin Profile & Language Preferences */}
          <AdminProfilePanel
            onLanguageSync={(l) => setLang(l)}
            onNameSync={(name) => setSession((prev) => (prev ? { ...prev, actorName: name } : prev))}
          />
        </div>
      )}

      <ConfirmDialog
        open={confirmSaveOpen}
        title="Save System Configuration Changes"
        description="Apply updated platform settings and role permissions? This configuration change will be logged in the immutable system audit trail."
        confirmLabel="Apply & Audit"
        tone="primary"
        busy={savingSettings}
        onCancel={() => setConfirmSaveOpen(false)}
        onConfirm={() => void commitSettingsChanges()}
      />
    </div>
  );
}
