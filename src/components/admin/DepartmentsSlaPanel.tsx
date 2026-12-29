"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Building2,
  CheckCircle2,
  Clock,
  FolderCog,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { PolicyFlagBadge, PriorityBadge } from "@/components/Badges";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { SlaMonitoringPanel } from "@/components/SlaMonitoringPanel";
import { useAdminContext } from "@/components/admin/AdminContext";
import { AnimatedBackground } from "@/components/core/animated-background";
import { PillToggle } from "@/components/ui/PillToggle";
import type { PriorityLevel, SlaEscalationRuleRecord } from "@/lib/types";

interface DeptStatRow {
  department_id: string;
  department_name: string;
  service_scope: string;
  jurisdiction_type: string;
  jurisdiction_mapping: string;
  contact_email_demo: string;
  contact_channel: string;
  mock_webhook_id: string;
  notes: string;
  assignment_rule: string;
  escalation_hours: number;
  categoryCount: number;
  staffCount: number;
  grievanceCount: number;
  openCount: number;
  incidentCount: number;
}

interface CatStatRow {
  category_id: string;
  category: string;
  subcategory: string;
  responsible_department_id: string;
  responsible_department: string;
  default_assignee: string;
  sla_days: number;
  sensitive: boolean;
  identity_hiding: boolean;
  default_priority: PriorityLevel;
  auto_resolution_allowed: boolean;
  policy_note: string;
  grievanceCount: number;
  openCount: number;
  staffCount: number;
}

export function DepartmentsSlaPanel() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshMeta, showToast } = useAdminContext();

  const [tab, setTab] = useState<"departments" | "categories" | "sla">("departments");
  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const [departments, setDepartments] = useState<DeptStatRow[]>([]);
  const [categories, setCategories] = useState<CatStatRow[]>([]);
  const [slaRules, setSlaRules] = useState<SlaEscalationRuleRecord[]>([]);
  const [loading, setLoading] = useState(true);

  // Department Modal
  const [deptModal, setDeptModal] = useState<{ mode: "create" | "edit"; data: DeptStatRow } | null>(null);
  // Category Modal
  const [catModal, setCatModal] = useState<{ mode: "create" | "edit"; data: CatStatRow } | null>(null);
  // Delete Confirmation
  const [deleteConfirm, setDeleteConfirm] = useState<{ kind: "dept" | "cat"; id: string; label: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [dRes, cRes, sRes] = await Promise.all([
        fetch("/api/admin/departments"),
        fetch("/api/admin/categories"),
        fetch("/api/admin/sla"),
      ]);
      if (dRes.ok) {
        const d = await dRes.json();
        setDepartments(d.departments ?? []);
      }
      if (cRes.ok) {
        const c = await cRes.json();
        setCategories(c.categories ?? []);
      }
      if (sRes.ok) {
        const s = await sRes.json();
        setSlaRules(s.rules ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function saveDepartment(e: React.FormEvent) {
    e.preventDefault();
    if (!deptModal) return;
    setBusy(true);
    try {
      const method = deptModal.mode === "create" ? "POST" : "PATCH";
      const res = await fetch("/api/admin/departments", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(deptModal.data),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error ?? "Failed to save department.");
      } else {
        showToast("ok", `Department ${deptModal.data.department_id} saved.`);
        setDeptModal(null);
        await Promise.all([loadAll(), refreshMeta()]);
      }
    } finally {
      setBusy(false);
    }
  }

  async function saveCategory(e: React.FormEvent) {
    e.preventDefault();
    if (!catModal) return;
    setBusy(true);
    try {
      const method = catModal.mode === "create" ? "POST" : "PATCH";
      const res = await fetch("/api/admin/categories", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(catModal.data),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error ?? "Failed to save category.");
      } else {
        showToast("ok", `Category ${catModal.data.category_id} saved.`);
        setCatModal(null);
        await Promise.all([loadAll(), refreshMeta()]);
      }
    } finally {
      setBusy(false);
    }
  }

  async function executeDelete() {
    if (!deleteConfirm) return;
    const { kind, id } = deleteConfirm;
    setDeleteConfirm(null);
    const url =
      kind === "dept"
        ? `/api/admin/departments?departmentId=${encodeURIComponent(id)}`
        : `/api/admin/categories?categoryId=${encodeURIComponent(id)}`;
    const res = await fetch(url, { method: "DELETE" });
    const data = await res.json();
    if (!res.ok) {
      showToast("err", data.error ?? "Deletion blocked by safeguard.");
    } else {
      showToast("ok", `${id} deleted safely.`);
      await Promise.all([loadAll(), refreshMeta()]);
    }
  }

  async function saveSlaRule(rule: SlaEscalationRuleRecord) {
    setBusy(true);
    try {
      const res = await fetch("/api/admin/sla", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(rule),
      });
      const data = await res.json();
      if (!res.ok) {
        showToast("err", data.error ?? "Failed to update SLA rule.");
      } else {
        setSlaRules(data.rules ?? []);
        showToast("ok", `Updated escalation rule ${rule.rule_id}.`);
      }
    } finally {
      setBusy(false);
    }
  }

  const term = q.trim().toLowerCase();
  const filteredDepts = departments.filter(
    (d) =>
      !term ||
      d.department_id.toLowerCase().includes(term) ||
      d.department_name.toLowerCase().includes(term) ||
      d.service_scope.toLowerCase().includes(term)
  );
  const filteredCats = categories.filter(
    (c) =>
      !term ||
      c.category_id.toLowerCase().includes(term) ||
      c.category.toLowerCase().includes(term) ||
      c.subcategory.toLowerCase().includes(term) ||
      c.responsible_department_id.toLowerCase().includes(term)
  );

  return (
    <div className="space-y-4">
      <ConfirmDialog
        open={Boolean(deleteConfirm)}
        title={`Delete ${deleteConfirm?.id}?`}
        description={`Attempt to delete ${deleteConfirm?.label}. Deletion is strictly blocked if any complaints, categories, incidents, or officer assignments still reference it.`}
        confirmLabel="Confirm Delete"
        tone="danger"
        onCancel={() => setDeleteConfirm(null)}
        onConfirm={executeDelete}
      />

      {/* Tabs + Search + Add */}
      <div className="bg-white rounded-lg border border-slate-200 p-3 flex flex-wrap items-center justify-between gap-3">
        <AnimatedBackground
          value={tab}
          onValueChange={(id) => {
            if (id) setTab(id as "departments" | "categories" | "sla");
          }}
          className="rounded-lg bg-[#142B4A]"
          transition={{ type: "spring", bounce: 0.2, duration: 0.3 }}
          wrapperClassName="relative flex flex-wrap gap-1.5"
        >
          <button
            type="button"
            data-id="departments"
            className={`h-8 inline-flex items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold transition-colors duration-300 cursor-pointer ${
              tab === "departments" ? "text-white" : "text-[#334155] hover:text-[#142B4A]"
            }`}
          >
            <Building2 className="w-3.5 h-3.5" /> Departments ({departments.length})
          </button>
          <button
            type="button"
            data-id="categories"
            className={`h-8 inline-flex items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold transition-colors duration-300 cursor-pointer ${
              tab === "categories" ? "text-white" : "text-[#334155] hover:text-[#142B4A]"
            }`}
          >
            <FolderCog className="w-3.5 h-3.5" /> Categories &amp; SLA ({categories.length})
          </button>
          <button
            type="button"
            data-id="sla"
            className={`h-8 inline-flex items-center gap-1.5 px-3.5 rounded-lg text-xs font-semibold transition-colors duration-300 cursor-pointer ${
              tab === "sla" ? "text-white" : "text-[#334155] hover:text-[#142B4A]"
            }`}
          >
            <Clock className="w-3.5 h-3.5" /> Escalation Rules &amp; Breaches
          </button>
        </AnimatedBackground>

        <div className="flex flex-wrap items-center gap-2">
          {tab !== "sla" && (
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute left-2.5 pointer-events-none" />
              <input
                type="text"
                aria-label="Search departments or categories"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search ID, name, scope..."
                className="h-8 pl-8 pr-3 rounded-lg border border-slate-200 bg-[#F8FAFC] text-xs w-48 sm:w-60"
              />
            </div>
          )}

          {tab === "departments" && (
            <button
              type="button"
              onClick={() =>
                setDeptModal({
                  mode: "create",
                  data: {
                    department_id: `D${String(departments.length + 1).padStart(3, "0")}`,
                    department_name: "",
                    service_scope: "",
                    jurisdiction_type: "District & Taluka",
                    jurisdiction_mapping: "All 16 Talukas",
                    contact_email_demo: "",
                    contact_channel: "Portal & Mock Webhook",
                    mock_webhook_id: "",
                    notes: "",
                    assignment_rule: "LOAD_BALANCED",
                    escalation_hours: 24,
                    categoryCount: 0,
                    staffCount: 0,
                    grievanceCount: 0,
                    openCount: 0,
                    incidentCount: 0,
                  },
                })
              }
              className="h-8 inline-flex items-center gap-1 px-3 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Department
            </button>
          )}

          {tab === "categories" && (
            <button
              type="button"
              onClick={() =>
                setCatModal({
                  mode: "create",
                  data: {
                    category_id: `C${String(categories.length + 1).padStart(3, "0")}`,
                    category: "",
                    subcategory: "",
                    responsible_department_id: departments[0]?.department_id ?? "D001",
                    responsible_department: departments[0]?.department_name ?? "",
                    default_assignee: "Department Officer",
                    sla_days: 5,
                    sensitive: false,
                    identity_hiding: false,
                    default_priority: "MEDIUM",
                    auto_resolution_allowed: true,
                    policy_note: "",
                    grievanceCount: 0,
                    openCount: 0,
                    staffCount: 0,
                  },
                })
              }
              className="h-8 inline-flex items-center gap-1 px-3 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" /> Add Category
            </button>
          )}
        </div>
      </div>

      {/* Tab 1: Departments */}
      {tab === "departments" && (
        loading ? (
          <div className="bg-white rounded-lg border border-slate-200 p-8 text-center text-sm text-[#64748B]">
            Loading departments...
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            {filteredDepts.map((d) => {
              const hasRefs = d.grievanceCount > 0 || d.categoryCount > 0 || d.staffCount > 0 || d.incidentCount > 0;
              return (
                <div key={d.department_id} className="bg-white rounded-lg border border-slate-200 p-4 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-sm text-[#142B4A]">
                        {d.department_id} • {d.department_name}
                      </div>
                      <div className="text-[#334155] mt-0.5">{d.service_scope}</div>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setDeptModal({ mode: "edit", data: d })}
                        className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-[#142B4A] font-semibold cursor-pointer"
                      >
                        <Pencil className="w-3 h-3" /> Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setDeleteConfirm({
                            kind: "dept",
                            id: d.department_id,
                            label: `${d.department_id} (${d.department_name})`,
                          })
                        }
                        title={hasRefs ? "Safeguard active: referenced by records" : "Delete unreferenced department"}
                        className="h-7 px-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 text-[11px] text-[#64748B]">
                    <span>Assignment Rule: <strong className="text-[#172033]">{d.assignment_rule}</strong></span>
                    <span>Escalation: <strong className="text-[#172033]">{d.escalation_hours}h</strong></span>
                    <span>Categories: <strong>{d.categoryCount}</strong></span>
                    <span>Open: <strong>{d.openCount}</strong> / {d.grievanceCount}</span>
                  </div>
                  <div className="flex items-center justify-between text-[11px] text-[#64748B] pt-1 border-t border-slate-100">
                    <span className="truncate">{d.contact_email_demo} • {d.mock_webhook_id}</span>
                    <button
                      type="button"
                      onClick={() => router.push(`/admin/complaints?departmentId=${encodeURIComponent(d.department_id)}`)}
                      className="font-semibold text-[#2563EB] hover:underline shrink-0 ml-2"
                    >
                      View Queue
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )
      )}

      {/* Tab 2: Categories & Resolution Limits */}
      {tab === "categories" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {filteredCats.map((c) => (
            <div key={c.category_id} className="bg-white rounded-lg border border-slate-200 p-4 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-bold text-[#172033]">
                    {c.category_id} • {c.subcategory}
                  </div>
                  <div className="text-[#334155]">
                    {c.category} → <strong className="text-[#142B4A]">{c.responsible_department_id}</strong> • SLA{" "}
                    <strong>{c.sla_days}d</strong> • Assignee: {c.default_assignee}
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <PriorityBadge priority={c.default_priority} />
                  <button
                    type="button"
                    onClick={() => setCatModal({ mode: "edit", data: c })}
                    className="h-7 inline-flex items-center gap-1 px-2.5 rounded-lg bg-slate-100 hover:bg-blue-50 text-[#142B4A] font-semibold cursor-pointer"
                  >
                    <Pencil className="w-3 h-3" /> Edit
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteConfirm({
                        kind: "cat",
                        id: c.category_id,
                        label: `${c.category_id} (${c.subcategory})`,
                      })
                    }
                    className="h-7 px-2 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-800 border border-rose-200 cursor-pointer"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              </div>
              <div className="text-[11px] text-[#64748B]">{c.policy_note}</div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-100">
                <div className="flex flex-wrap gap-1">
                  {c.sensitive && <PolicyFlagBadge flag="SENSITIVE_MANDATORY_HUMAN_REVIEW" />}
                  {c.identity_hiding && <PolicyFlagBadge flag="IDENTITY_PROTECTED" />}
                  {!c.auto_resolution_allowed && <PolicyFlagBadge flag="NO_AUTO_CLOSE" />}
                </div>
                <span className="text-[11px] text-[#64748B]">
                  {c.openCount} open / {c.grievanceCount} total
                </span>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 3: Configurable SLA Escalation Rules & Live Watchlist */}
      {tab === "sla" && (
        <div className="space-y-5">
          <div className="bg-white rounded-lg border border-slate-200 p-5 space-y-3">
            <div>
              <h3 className="text-sm font-bold text-[#142B4A]">Configurable SLA Escalation Rules (PostgreSQL)</h3>
              <p className="text-xs text-[#64748B]">
                Adjust escalation thresholds, target roles, and notification flags. Changes are persisted and audited.
              </p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {slaRules.map((rule) => (
                <div key={rule.rule_id} className="p-3.5 rounded-lg border border-slate-200 bg-[#F8FAFC] space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#142B4A]">
                      Level {rule.level_order}: {rule.level_name}
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rule.is_active}
                        onChange={(e) => {
                          const updated = { ...rule, is_active: e.target.checked };
                          setSlaRules((prev) => prev.map((x) => (x.rule_id === rule.rule_id ? updated : x)));
                        }}
                      />
                      Active
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] text-[#64748B] mb-0.5">Threshold (% of SLA)</label>
                      <input
                        type="number"
                        min={10}
                        max={500}
                        value={rule.threshold_pct}
                        onChange={(e) => {
                          const val = Number(e.target.value) || 80;
                          setSlaRules((prev) =>
                            prev.map((x) => (x.rule_id === rule.rule_id ? { ...x, threshold_pct: val } : x))
                          );
                        }}
                        className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2.5"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-[#64748B] mb-0.5">Escalate To Role</label>
                      <select
                        value={rule.escalate_to_role}
                        onChange={(e) =>
                          setSlaRules((prev) =>
                            prev.map((x) =>
                              x.rule_id === rule.rule_id ? { ...x, escalate_to_role: e.target.value } : x
                            )
                          )
                        }
                        className="h-8 w-full rounded-lg border border-slate-200 bg-white px-2"
                      >
                        <option value="DEPT_OFFICER">DEPT_OFFICER</option>
                        <option value="CATEGORY_OFFICER">CATEGORY_OFFICER</option>
                        <option value="ADMIN">ADMIN</option>
                      </select>
                    </div>
                  </div>
                  <div className="text-[11px] text-[#334155]">{rule.description}</div>
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => saveSlaRule(rule)}
                      className="h-8 px-3 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold cursor-pointer"
                    >
                      Save Rule
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <SlaMonitoringPanel
            onOpenCase={(gid) => router.push(`/admin/complaints?grievanceId=${encodeURIComponent(gid)}`)}
          />
        </div>
      )}

      {/* Department Create/Edit Modal */}
      {deptModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true">
          <form onSubmit={saveDepartment} className="bg-white rounded-lg border border-slate-200 max-w-lg w-full p-5 space-y-3 text-xs shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-base font-bold text-[#172033]">
                {deptModal.mode === "create" ? "Create Department" : `Edit Department ${deptModal.data.department_id}`}
              </h3>
              <button type="button" onClick={() => setDeptModal(null)}>
                <X className="w-4 h-4 text-[#64748B]" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Department ID *</label>
                <input
                  type="text"
                  required
                  disabled={deptModal.mode === "edit"}
                  value={deptModal.data.department_id}
                  onChange={(e) => setDeptModal({ ...deptModal, data: { ...deptModal.data, department_id: e.target.value } })}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Department Name *</label>
                <input
                  type="text"
                  required
                  value={deptModal.data.department_name}
                  onChange={(e) => setDeptModal({ ...deptModal, data: { ...deptModal.data, department_name: e.target.value } })}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Service Scope *</label>
                <input
                  type="text"
                  required
                  value={deptModal.data.service_scope}
                  onChange={(e) => setDeptModal({ ...deptModal, data: { ...deptModal.data, service_scope: e.target.value } })}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Assignment Rule</label>
                <select
                  value={deptModal.data.assignment_rule}
                  onChange={(e) => setDeptModal({ ...deptModal, data: { ...deptModal.data, assignment_rule: e.target.value } })}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5"
                >
                  <option value="LOAD_BALANCED">Load Balanced (Lowest Queue)</option>
                  <option value="TALUKA_MATCH">Taluka Region Match</option>
                  <option value="DEFAULT_ASSIGNEE">Default Department Assignee</option>
                  <option value="MANUAL_TRIAGE">Manual Officer Triage</option>
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Escalation Window (Hours)</label>
                <input
                  type="number"
                  min={1}
                  max={720}
                  value={deptModal.data.escalation_hours}
                  onChange={(e) =>
                    setDeptModal({
                      ...deptModal,
                      data: { ...deptModal.data, escalation_hours: Number(e.target.value) || 24 },
                    })
                  }
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Demo Email Channel</label>
                <input
                  type="text"
                  value={deptModal.data.contact_email_demo}
                  onChange={(e) => setDeptModal({ ...deptModal, data: { ...deptModal.data, contact_email_demo: e.target.value } })}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Jurisdiction Mapping</label>
                <input
                  type="text"
                  value={deptModal.data.jurisdiction_mapping}
                  onChange={(e) => setDeptModal({ ...deptModal, data: { ...deptModal.data, jurisdiction_mapping: e.target.value } })}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setDeptModal(null)} className="h-9 px-3 rounded-lg border border-slate-200">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-9 inline-flex items-center gap-1.5 px-4 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Save Department
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Category Create/Edit Modal */}
      {catModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4" role="dialog" aria-modal="true">
          <form onSubmit={saveCategory} className="bg-white rounded-lg border border-slate-200 max-w-lg w-full p-5 space-y-3 text-xs shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-2.5">
              <h3 className="text-base font-bold text-[#172033]">
                {catModal.mode === "create" ? "Create Category" : `Edit Category ${catModal.data.category_id}`}
              </h3>
              <button type="button" onClick={() => setCatModal(null)}>
                <X className="w-4 h-4 text-[#64748B]" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold mb-1">Category ID *</label>
                <input
                  type="text"
                  required
                  disabled={catModal.mode === "edit"}
                  value={catModal.data.category_id}
                  onChange={(e) => setCatModal({ ...catModal, data: { ...catModal.data, category_id: e.target.value } })}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3 disabled:opacity-60"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Responsible Department *</label>
                <select
                  value={catModal.data.responsible_department_id}
                  onChange={(e) => setCatModal({ ...catModal, data: { ...catModal.data, responsible_department_id: e.target.value } })}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5"
                >
                  {departments.map((d) => (
                    <option key={d.department_id} value={d.department_id}>
                      {d.department_id} • {d.department_name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block font-semibold mb-1">Category Group *</label>
                <input
                  type="text"
                  required
                  value={catModal.data.category}
                  onChange={(e) => setCatModal({ ...catModal, data: { ...catModal.data, category: e.target.value } })}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Subcategory *</label>
                <input
                  type="text"
                  required
                  value={catModal.data.subcategory}
                  onChange={(e) => setCatModal({ ...catModal, data: { ...catModal.data, subcategory: e.target.value } })}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">SLA Limit (Days) *</label>
                <input
                  type="number"
                  min={1}
                  max={180}
                  required
                  value={catModal.data.sla_days}
                  onChange={(e) =>
                    setCatModal({ ...catModal, data: { ...catModal.data, sla_days: Number(e.target.value) || 5 } })
                  }
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3"
                />
              </div>
              <div>
                <label className="block font-semibold mb-1">Default Priority</label>
                <select
                  value={catModal.data.default_priority}
                  onChange={(e) =>
                    setCatModal({
                      ...catModal,
                      data: { ...catModal.data, default_priority: e.target.value as PriorityLevel },
                    })
                  }
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-2.5"
                >
                  <option value="CRITICAL">CRITICAL</option>
                  <option value="HIGH">HIGH</option>
                  <option value="MEDIUM">MEDIUM</option>
                  <option value="LOW">LOW</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label className="block font-semibold mb-1">Default Assignee Rule</label>
                <input
                  type="text"
                  value={catModal.data.default_assignee}
                  onChange={(e) => setCatModal({ ...catModal, data: { ...catModal.data, default_assignee: e.target.value } })}
                  className="h-9 w-full rounded-lg border border-slate-200 bg-[#F8FAFC] px-3"
                />
              </div>
              <div className="sm:col-span-2 flex flex-wrap gap-4 pt-1">
                <PillToggle
                  ariaLabel="Sensitive (Mandatory Human Review)"
                  label="Sensitive (Mandatory Human Review)"
                  checked={catModal.data.sensitive}
                  onChange={(next) =>
                    setCatModal({
                      ...catModal,
                      data: {
                        ...catModal.data,
                        sensitive: next,
                        auto_resolution_allowed: next ? false : catModal.data.auto_resolution_allowed,
                      },
                    })
                  }
                />
                <PillToggle
                  ariaLabel="Identity Protected"
                  label="Identity Protected"
                  checked={catModal.data.identity_hiding}
                  onChange={(next) =>
                    setCatModal({ ...catModal, data: { ...catModal.data, identity_hiding: next } })
                  }
                />
                <PillToggle
                  ariaLabel="Allow Routine Auto-Routing"
                  label="Allow Routine Auto-Routing"
                  disabled={catModal.data.sensitive}
                  checked={catModal.data.auto_resolution_allowed}
                  onChange={(next) =>
                    setCatModal({
                      ...catModal,
                      data: { ...catModal.data, auto_resolution_allowed: next },
                    })
                  }
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button type="button" onClick={() => setCatModal(null)} className="h-9 px-3 rounded-lg border border-slate-200">
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="h-9 inline-flex items-center gap-1.5 px-4 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white font-semibold"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> Save Category
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
