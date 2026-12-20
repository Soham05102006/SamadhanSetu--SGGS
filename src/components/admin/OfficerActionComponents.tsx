"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Copy,
  Eye,
  FolderOpen,
  History,
  KeyRound,
  Pencil,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import type { SupervisedOfficerSummary } from "@/lib/admin-service";
import type { CategoryRecord, DepartmentRecord, OfficerPermissions } from "@/lib/types";

export type OfficerStatusValue =
  | "Active"
  | "Inactive"
  | "Suspended"
  | "On Leave"
  | "Deactivated";

export const OFFICER_STATUS_OPTIONS: OfficerStatusValue[] = [
  "Active",
  "Inactive",
  "Suspended",
  "On Leave",
  "Deactivated",
];

export interface OfficerStatusHistoryItem {
  event_id: string;
  action: string;
  actor_name: string;
  reason: string;
  previousStatus: string | null;
  newStatus: string | null;
  lastWorkingDay: string | null;
  created_at: string;
}

export function OfficerStatusBadge({
  officer,
}: {
  officer: Pick<SupervisedOfficerSummary, "is_active" | "accountStatus" | "onLeaveToday">;
}) {
  const effective =
    officer.onLeaveToday && officer.accountStatus === "Active"
      ? "On Leave"
      : officer.accountStatus || (officer.is_active ? "Active" : "Inactive");

  const styles: Record<string, string> = {
    Active:
      "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/50 dark:text-emerald-300 dark:border-emerald-800",
    "On Leave":
      "bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-800",
    Inactive:
      "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
    Suspended:
      "bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-950/50 dark:text-orange-300 dark:border-orange-800",
    Deactivated:
      "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-800",
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-[4px] text-[11px] font-semibold border ${
        styles[effective] ?? styles.Inactive
      }`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${
          effective === "Active"
            ? "bg-emerald-500"
            : effective === "On Leave"
              ? "bg-amber-500"
              : effective === "Deactivated" || effective === "Suspended"
                ? "bg-rose-500"
                : "bg-slate-400"
        }`}
      />
      {effective}
    </span>
  );
}

interface OfficerActionMenuProps {
  officer: SupervisedOfficerSummary;
  anchor: { x: number; y: number };
  onClose: () => void;
  onViewRecord: (officer: SupervisedOfficerSummary) => void;
  onViewCases: (officer: SupervisedOfficerSummary) => void;
  onEdit: (officer: SupervisedOfficerSummary) => void;
  onUpdatePassword: (officer: SupervisedOfficerSummary) => void;
  onUpdateStatus: (officer: SupervisedOfficerSummary) => void;
  onCopyId: (officer: SupervisedOfficerSummary) => void;
  onToggleActive: (officer: SupervisedOfficerSummary) => void;
}

export function OfficerActionMenu({
  officer,
  anchor,
  onClose,
  onViewRecord,
  onViewCases,
  onEdit,
  onUpdatePassword,
  onUpdateStatus,
  onCopyId,
  onToggleActive,
}: OfficerActionMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    const onOutsideClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (menuRef.current && !menuRef.current.contains(target)) {
        // Allow clicking the same 3-dot button to toggle naturally
        if (!target?.closest("[data-officer-menu-trigger='true']")) {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("click", onOutsideClick);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("click", onOutsideClick);
    };
  }, [onClose]);

  // Clamp position inside viewport (flips upward/leftward near edges)
  const menuWidth = 248;
  const menuHeight = 330;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1280;
  const vh = typeof window !== "undefined" ? window.innerHeight : 800;
  const left = Math.max(12, Math.min(anchor.x, vw - menuWidth - 12));
  const top =
    anchor.y + menuHeight > vh - 12
      ? Math.max(12, anchor.y - menuHeight)
      : Math.max(12, anchor.y);

  const runAction = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      aria-label={`Actions for ${officer.full_name}`}
      style={{ position: "fixed", top, left, width: menuWidth, zIndex: 60 }}
      className="bg-white dark:bg-slate-900 rounded-lg border border-[#E2E8F0] dark:border-slate-700 shadow-xl overflow-hidden text-xs animate-in fade-in duration-100"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Contextual Menu Header */}
      <div className="px-3.5 py-2.5 bg-[#F8FAFC] dark:bg-slate-800/70 border-b border-[#E2E8F0] dark:border-slate-700 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <p className="font-bold text-[#0F172A] dark:text-slate-100 truncate">
            {officer.full_name}
          </p>
          <OfficerStatusBadge officer={officer} />
        </div>
        <p className="text-[11px] text-[#64748B] dark:text-slate-400 truncate">
          {officer.user_id} · {officer.email_demo}
        </p>
      </div>

      {/* Menu Items */}
      <div className="p-1.5 space-y-0.5">
        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onViewRecord(officer))}
          className="w-full text-left px-2.5 py-1.5 rounded-md text-[#0F172A] dark:text-slate-200 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
        >
          <Eye className="w-3.5 h-3.5 text-[#64748B]" /> View Record
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onViewCases(officer))}
          className="w-full text-left px-2.5 py-1.5 rounded-md text-[#0F172A] dark:text-slate-200 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
        >
          <FolderOpen className="w-3.5 h-3.5 text-[#64748B]" /> View Assigned Cases
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onEdit(officer))}
          className="w-full text-left px-2.5 py-1.5 rounded-md text-[#0F172A] dark:text-slate-200 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
        >
          <Pencil className="w-3.5 h-3.5 text-[#64748B]" /> Edit Officer / Permissions
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onUpdatePassword(officer))}
          className="w-full text-left px-2.5 py-1.5 rounded-md text-[#0F172A] dark:text-slate-200 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
        >
          <KeyRound className="w-3.5 h-3.5 text-[#64748B]" /> Update Password
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onUpdateStatus(officer))}
          className="w-full text-left px-2.5 py-1.5 rounded-md text-[#1E40AF] dark:text-blue-400 font-semibold hover:bg-blue-50 dark:hover:bg-blue-950/40 flex items-center gap-2.5 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Update Status
        </button>

        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onCopyId(officer))}
          className="w-full text-left px-2.5 py-1.5 rounded-md text-[#0F172A] dark:text-slate-200 hover:bg-[#F1F5F9] dark:hover:bg-slate-800 flex items-center gap-2.5 cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5 text-[#64748B]" /> Copy Officer ID
        </button>

        <div className="my-1 border-t border-[#F1F5F9] dark:border-slate-800" />

        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(() => onToggleActive(officer))}
          className={`w-full text-left px-2.5 py-1.5 rounded-md flex items-center gap-2.5 cursor-pointer font-medium ${
            officer.is_active
              ? "text-rose-700 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40"
              : "text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"
          }`}
        >
          {officer.is_active ? (
            <>
              <UserX className="w-3.5 h-3.5" /> Deactivate Officer
            </>
          ) : (
            <>
              <UserCheck className="w-3.5 h-3.5" /> Activate Officer
            </>
          )}
        </button>
      </div>
    </div>
  );
}

/* ============================================================================
 * Update Current Status Modal (with Current Status *, Last Working Day, Remark *)
 * ============================================================================ */
export function OfficerStatusModal({
  officer,
  isOpen,
  onClose,
  onSaved,
  showToast,
}: {
  officer: SupervisedOfficerSummary | null;
  isOpen: boolean;
  onClose: () => void;
  onSaved: () => Promise<void>;
  showToast: (type: "ok" | "err", text: string) => void;
}) {
  const [status, setStatus] = useState<OfficerStatusValue>("Active");
  const [lastWorkingDay, setLastWorkingDay] = useState("");
  const [remark, setRemark] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen || !officer) return;
    const initial = (officer.accountStatus ||
      (officer.is_active ? "Active" : "Inactive")) as OfficerStatusValue;
    setStatus(OFFICER_STATUS_OPTIONS.includes(initial) ? initial : "Active");
    setLastWorkingDay("");
    setRemark("");
    setValidationError(null);
  }, [isOpen, officer]);

  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, saving, onClose]);

  if (!isOpen || !officer) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!officer) return;
    const trimmedRemark = remark.trim();
    if (!trimmedRemark) {
      setValidationError("Remark is required before saving status changes.");
      return;
    }
    setValidationError(null);
    setSaving(true);
    try {
      const res = await fetch("/api/admin/officers", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: officer.user_id,
          accountStatus: status,
          lastWorkingDay: lastWorkingDay || null,
          statusRemark: trimmedRemark,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setValidationError(json.error || "Failed to update officer status.");
        return;
      }
      showToast("ok", `Status updated to ${status} for ${officer.full_name}.`);
      await onSaved();
      onClose();
    } catch {
      setValidationError("Network error while updating officer status.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[rgba(0,0,0,0.45)] backdrop-blur-[5px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="officer-status-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-[450px] max-w-[calc(100vw-32px)] max-h-[85vh] overflow-y-auto bg-white dark:bg-slate-900 rounded-[10px] border border-[#E2E8F0] dark:border-slate-700 shadow-2xl p-5 space-y-4 text-xs"
      >
        <div className="flex items-start justify-between gap-2 border-b border-[#F1F5F9] dark:border-slate-800 pb-3">
          <div>
            <h3
              id="officer-status-modal-title"
              className="text-base font-bold text-[#0F172A] dark:text-slate-100"
            >
              Update Current Status
            </h3>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              Change the current status for <strong className="text-[#0F172A] dark:text-slate-200">{officer.full_name}</strong>.
            </p>
          </div>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            aria-label="Close status modal"
            className="p-1 rounded-md text-[#64748B] hover:bg-[#F1F5F9] dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="font-semibold text-[#334155] dark:text-slate-200">
              Current Status <span className="text-rose-600">*</span>
            </span>
            <select
              required
              value={status}
              onChange={(e) => setStatus(e.target.value as OfficerStatusValue)}
              className="w-full h-9 px-3 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0F172A] dark:text-slate-100"
            >
              {OFFICER_STATUS_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </label>

          {/* Last Working Day field right after Current Status dropdown */}
          <label className="block space-y-1">
            <span className="font-semibold text-[#334155] dark:text-slate-200">
              Last Working Day
            </span>
            <input
              type="date"
              value={lastWorkingDay}
              onChange={(e) => setLastWorkingDay(e.target.value)}
              className="w-full h-9 px-3 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0F172A] dark:text-slate-100"
            />
          </label>

          <label className="block space-y-1">
            <span className="font-semibold text-[#334155] dark:text-slate-200">
              Remark <span className="text-rose-600">*</span>
            </span>
            <textarea
              required
              rows={3}
              value={remark}
              onChange={(e) => {
                setRemark(e.target.value);
                if (validationError) setValidationError(null);
              }}
              placeholder="Enter the reason for changing this officer's status..."
              className="w-full p-2.5 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0F172A] dark:text-slate-100 resize-y"
            />
          </label>

          {validationError && (
            <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
              {validationError}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2 border-t border-[#F1F5F9] dark:border-slate-800">
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="h-9 px-3.5 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#334155] dark:text-slate-200 font-semibold cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="h-9 px-4 rounded-md bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold disabled:opacity-60 cursor-pointer"
          >
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </form>
    </div>
  );
}

/* ============================================================================
 * Update Password Modal (Secure SHA-256 hash or One-Time Reset Code)
 * ============================================================================ */
export function OfficerPasswordModal({
  officer,
  isOpen,
  onClose,
  showToast,
}: {
  officer: SupervisedOfficerSummary | null;
  isOpen: boolean;
  onClose: () => void;
  showToast: (type: "ok" | "err", text: string) => void;
}) {
  const [mode, setMode] = useState<"set" | "token">("set");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [resetCode, setResetCode] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setMode("set");
    setNewPassword("");
    setConfirmPassword("");
    setReason("");
    setError(null);
    setResetCode(null);
  }, [isOpen, officer?.user_id]);

  if (!isOpen || !officer) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!officer) return;
    setError(null);

    if (mode === "set") {
      if (newPassword.length < 8) {
        setError("Password must be at least 8 characters long.");
        return;
      }
      if (newPassword !== confirmPassword) {
        setError("Passwords do not match.");
        return;
      }
    }

    setSaving(true);
    try {
      const res = await fetch("/api/admin/officers/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: officer.user_id,
          newPassword: mode === "set" ? newPassword : undefined,
          reason: reason.trim() || undefined,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || "Password update failed.");
        return;
      }
      if (mode === "token" && json.oneTimeResetCode) {
        setResetCode(json.oneTimeResetCode);
        showToast("ok", `One-time reset code generated for ${officer.user_id}.`);
      } else {
        showToast("ok", `Password securely updated for ${officer.full_name}.`);
        onClose();
      }
    } catch {
      setError("Network error while updating password.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[rgba(0,0,0,0.45)] backdrop-blur-[5px]"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        onClick={(e) => e.stopPropagation()}
        className="w-[450px] max-w-[calc(100vw-32px)] bg-white dark:bg-slate-900 rounded-[10px] border border-[#E2E8F0] dark:border-slate-700 shadow-2xl p-5 space-y-4 text-xs"
      >
        <div className="flex items-start justify-between border-b border-[#F1F5F9] dark:border-slate-800 pb-3">
          <div>
            <h3 className="text-base font-bold text-[#0F172A] dark:text-slate-100">
              Update Officer Password
            </h3>
            <p className="text-xs text-[#64748B] dark:text-slate-400 mt-0.5">
              {officer.full_name} ({officer.user_id})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-[#64748B] hover:bg-[#F1F5F9] dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setMode("set")}
            className={`flex-1 h-8 rounded-md font-semibold border ${
              mode === "set"
                ? "bg-[#142B4A] text-white border-[#142B4A]"
                : "bg-[#F8FAFC] dark:bg-slate-800 text-[#334155] dark:text-slate-300 border-[#E2E8F0] dark:border-slate-700"
            }`}
          >
            Set New Password
          </button>
          <button
            type="button"
            onClick={() => setMode("token")}
            className={`flex-1 h-8 rounded-md font-semibold border ${
              mode === "token"
                ? "bg-[#142B4A] text-white border-[#142B4A]"
                : "bg-[#F8FAFC] dark:bg-slate-800 text-[#334155] dark:text-slate-300 border-[#E2E8F0] dark:border-slate-700"
            }`}
          >
            One-Time Reset Code
          </button>
        </div>

        {mode === "set" ? (
          <div className="space-y-3">
            <label className="block space-y-1">
              <span className="font-semibold text-[#334155] dark:text-slate-200">
                New Password *
              </span>
              <input
                type="password"
                required
                minLength={8}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Minimum 8 characters"
                className="w-full h-9 px-3 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0F172A] dark:text-slate-100"
              />
            </label>
            <label className="block space-y-1">
              <span className="font-semibold text-[#334155] dark:text-slate-200">
                Confirm Password *
              </span>
              <input
                type="password"
                required
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full h-9 px-3 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0F172A] dark:text-slate-100"
              />
            </label>
          </div>
        ) : (
          <div className="p-3 rounded-md bg-[#F8FAFC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 space-y-2">
            <p className="text-[#475569] dark:text-slate-300">
              Generates a one-time SHA-256 hashed reset code valid for 1 hour and forces password change on next sign-in.
            </p>
            {resetCode && (
              <div className="p-2.5 rounded bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 font-mono font-bold text-emerald-800 dark:text-emerald-300">
                One-Time Code: {resetCode}
              </div>
            )}
          </div>
        )}

        <label className="block space-y-1">
          <span className="font-semibold text-[#334155] dark:text-slate-200">
            Audit Reason (Optional)
          </span>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. Scheduled credential rotation"
            className="w-full h-9 px-3 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#0F172A] dark:text-slate-100"
          />
        </label>

        {error && <p className="text-xs font-semibold text-rose-600">{error}</p>}

        <div className="flex justify-end gap-2 pt-2 border-t border-[#F1F5F9] dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="h-9 px-3.5 rounded-md border border-[#CBD5E1] dark:border-slate-700 bg-white dark:bg-slate-800 text-[#334155] dark:text-slate-200 font-semibold"
          >
            {resetCode ? "Done" : "Cancel"}
          </button>
          {!resetCode && (
            <button
              type="submit"
              disabled={saving}
              className="h-9 px-4 rounded-md bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold disabled:opacity-60"
            >
              {saving ? "Updating..." : mode === "set" ? "Save Password" : "Generate Code"}
            </button>
          )}
        </div>
      </form>
    </div>
  );
}

/* ============================================================================
 * View Officer Record Modal (Profile, Assignments, Permissions & Status History)
 * ============================================================================ */
export function OfficerDetailsModal({
  officer,
  isOpen,
  onClose,
  departments,
  categories,
  permissionLabels,
}: {
  officer: SupervisedOfficerSummary | null;
  isOpen: boolean;
  onClose: () => void;
  departments: DepartmentRecord[];
  categories: CategoryRecord[];
  permissionLabels: Array<{ key: keyof OfficerPermissions; label: string }>;
}) {
  const [statusHistory, setStatusHistory] = useState<OfficerStatusHistoryItem[]>([]);
  const [loadingHist, setLoadingHist] = useState(false);

  useEffect(() => {
    if (!isOpen || !officer) return;
    setLoadingHist(true);
    fetch(`/api/admin/supervision?officerId=${encodeURIComponent(officer.user_id)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => setStatusHistory(d?.statusHistory ?? []))
      .catch(() => setStatusHistory([]))
      .finally(() => setLoadingHist(false));
  }, [isOpen, officer?.user_id, officer]);

  useEffect(() => {
    if (!isOpen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !officer) return null;

  const deptNames = officer.departmentIds.map((id) => {
    const d = departments.find((x) => x.department_id === id);
    return d ? `${id} (${d.department_name})` : id;
  });
  const catNames = officer.categoryIds.map((id) => {
    const c = categories.find((x) => x.category_id === id);
    return c ? `${id} (${c.subcategory})` : id;
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[rgba(8,18,35,0.5)] backdrop-blur-[5px]"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-[92vw] max-w-[760px] max-h-[86vh] flex flex-col bg-white dark:bg-slate-900 rounded-lg border border-[#E2E8F0] dark:border-slate-700 shadow-2xl overflow-hidden text-xs"
      >
        <div className="px-5 py-3.5 border-b border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 flex items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-base font-bold text-[#0F172A] dark:text-slate-100">
                {officer.full_name}
              </h3>
              <OfficerStatusBadge officer={officer} />
            </div>
            <p className="text-[11px] text-[#64748B] dark:text-slate-400">
              {officer.user_id} · {officer.role} · {officer.email_demo}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close officer record"
            className="p-1.5 rounded-md border border-[#E2E8F0] dark:border-slate-700 text-[#64748B] hover:bg-white dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-md border border-[#E2E8F0] dark:border-slate-700 p-2.5">
              <span className="text-[10px] text-[#64748B]">Assigned Cases</span>
              <p className="text-base font-bold text-[#0F172A] dark:text-slate-100">
                {officer.assignedCount}
              </p>
            </div>
            <div className="rounded-md border border-[#E2E8F0] dark:border-slate-700 p-2.5">
              <span className="text-[10px] text-[#64748B]">Pending</span>
              <p className="text-base font-bold text-amber-700 dark:text-amber-400">
                {officer.pendingCount}
              </p>
            </div>
            <div className="rounded-md border border-[#E2E8F0] dark:border-slate-700 p-2.5">
              <span className="text-[10px] text-[#64748B]">Resolved</span>
              <p className="text-base font-bold text-emerald-700 dark:text-emerald-400">
                {officer.resolvedCount}
              </p>
            </div>
            <div className="rounded-md border border-[#E2E8F0] dark:border-slate-700 p-2.5">
              <span className="text-[10px] text-[#64748B]">SLA Compliance</span>
              <p className="text-base font-bold text-[#142B4A] dark:text-blue-400">
                {officer.slaCompliancePct ?? 100}%
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-3.5">
            <div>
              <strong>Designation:</strong> {officer.designation || "Not specified"}
            </div>
            <div>
              <strong>Region / Taluka:</strong> {officer.assignedRegion || "All Talukas"}
            </div>
            <div>
              <strong>Departments:</strong>{" "}
              {deptNames.length > 0 ? deptNames.join(", ") : "None assigned"}
            </div>
            <div>
              <strong>Categories:</strong>{" "}
              {catNames.length > 0 ? catNames.join(", ") : "All within department"}
            </div>
            <div>
              <strong>Account Created:</strong>{" "}
              {officer.createdAt ? officer.createdAt.slice(0, 10) : "Seeded account"}
            </div>
            <div>
              <strong>Resolution Rate:</strong> {officer.resolutionRatePct ?? 0}% (Avg{" "}
              {officer.avgResolutionDays ?? 0}d)
            </div>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-3.5 space-y-2">
            <p className="font-bold text-[#0F172A] dark:text-slate-100 flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#142B4A] dark:text-blue-400" /> Active Permissions
            </p>
            <div className="flex flex-wrap gap-1.5">
              {permissionLabels.map((p) => {
                const allowed = Boolean(officer.permissions?.[p.key]);
                return (
                  <span
                    key={p.key}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] border text-[11px] font-medium ${
                      allowed
                        ? "bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800"
                        : "bg-slate-100 text-slate-500 border-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:border-slate-700 line-through"
                    }`}
                  >
                    <CheckCircle2 className="w-3 h-3" /> {p.label}
                  </span>
                );
              })}
            </div>
          </div>

          <div className="rounded-lg border border-[#E2E8F0] dark:border-slate-700 p-3.5 space-y-2">
            <p className="font-bold text-[#0F172A] dark:text-slate-100 flex items-center gap-1.5">
              <History className="w-4 h-4 text-[#64748B]" /> Status &amp; Account Audit History
            </p>
            {loadingHist ? (
              <p className="text-[#64748B]">Loading status history...</p>
            ) : statusHistory.length === 0 ? (
              <p className="text-[#64748B]">No recorded status changes yet.</p>
            ) : (
              <div className="space-y-1.5 max-h-44 overflow-y-auto">
                {statusHistory.map((h) => (
                  <div
                    key={h.event_id}
                    className="p-2 rounded bg-[#F8FAFC] dark:bg-slate-800 border border-[#E2E8F0] dark:border-slate-700 flex items-start justify-between gap-2"
                  >
                    <div>
                      <p className="font-semibold text-[#0F172A] dark:text-slate-100">
                        {h.previousStatus && h.newStatus
                          ? `${h.previousStatus} -> ${h.newStatus}`
                          : h.action}
                        {h.lastWorkingDay ? ` (Last Working Day: ${h.lastWorkingDay})` : ""}
                      </p>
                      <p className="text-[#475569] dark:text-slate-300">{h.reason}</p>
                      <p className="text-[10px] text-[#64748B]">Updated by {h.actor_name}</p>
                    </div>
                    <span className="text-[10px] text-[#64748B] shrink-0">
                      {h.created_at.slice(0, 16).replace("T", " ")}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3 border-t border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-900 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="h-8 px-4 rounded-md bg-[#142B4A] text-white font-semibold"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
