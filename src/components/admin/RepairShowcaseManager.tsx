"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import { BeforeAfterSlider } from "@/components/shared/BeforeAfterSlider";

interface AdminShowcaseItem {
  showcase_id: string;
  title: string;
  description: string;
  department_name: string;
  category_name: string;
  locality: string;
  before_url: string;
  after_url: string;
  is_published: boolean;
  permission_confirmed: boolean;
  gemini_result: {
    comparison_summary: string;
    assessment: string;
    assessment_reason: string;
    model_name: string;
  } | null;
  created_at: string;
}

export function RepairShowcaseManager() {
  const [items, setItems] = useState<AdminShowcaseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [departmentName, setDepartmentName] = useState("Public Works Department");
  const [categoryName, setCategoryName] = useState("Potholes / damaged roads");
  const [locality, setLocality] = useState("Nanded");
  const [beforeFile, setBeforeFile] = useState<File | null>(null);
  const [afterFile, setAfterFile] = useState<File | null>(null);
  const [runGemini, setRunGemini] = useState(true);
  const [permissionConfirmed, setPermissionConfirmed] = useState(false);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/repair-showcases", { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as { items?: AdminShowcaseItem[] };
        setItems(data.items ?? []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!beforeFile || !afterFile) {
      setMsg({ type: "err", text: "Please select both Before and After image files." });
      return;
    }
    setSubmitting(true);
    setMsg(null);
    try {
      const form = new FormData();
      form.set("title", title);
      form.set("description", description);
      form.set("departmentName", departmentName);
      form.set("categoryName", categoryName);
      form.set("locality", locality);
      form.set("runGemini", String(runGemini));
      form.set("permissionConfirmed", String(permissionConfirmed));
      form.set("beforeImage", beforeFile);
      form.set("afterImage", afterFile);

      const res = await fetch("/api/admin/repair-showcases", { method: "POST", body: form });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data?.error || "Failed to create showcase." });
        return;
      }
      setMsg({
        type: "ok",
        text: data?.gemini_error
          ? `Showcase saved as draft (Gemini note: ${data.gemini_error}).`
          : "Showcase saved as draft with Gemini AI comparison.",
      });
      setTitle("");
      setDescription("");
      setBeforeFile(null);
      setAfterFile(null);
      setPermissionConfirmed(false);
      await loadItems();
    } finally {
      setSubmitting(false);
    }
  }

  async function patchItem(id: string, payload: Record<string, unknown>) {
    setBusyId(id);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/repair-showcases/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data?.error || "Update failed." });
        return;
      }
      setMsg({
        type: "ok",
        text: data?.gemini_error ? `Updated (Gemini note: ${data.gemini_error})` : "Showcase updated.",
      });
      await loadItems();
    } finally {
      setBusyId(null);
    }
  }

  async function deleteItem(id: string) {
    setBusyId(id);
    setMsg(null);
    try {
      const res = await fetch(`/api/admin/repair-showcases/${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (res.ok) {
        setMsg({ type: "ok", text: "Showcase deleted." });
        await loadItems();
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="rounded-lg border border-[#E9DDD0] bg-[#FFFDFB] p-5 sm:p-6 space-y-5">
      <div>
        <h2 className="font-serif text-lg font-bold text-[#15110E]">
          Landing Page Repair Showcase Management
        </h2>
        <p className="text-xs text-[#6B615A] mt-0.5">
          Upload Before &amp; After pairs separately from official citizen grievance records.
          Admin must explicitly confirm publishing permission and click Publish before any item
          appears on the public landing page.
        </p>
      </div>

      {msg && (
        <div
          className={`rounded border px-3 py-2 text-xs ${
            msg.type === "ok"
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-rose-200 bg-rose-50 text-rose-900"
          }`}
        >
          {msg.text}
        </div>
      )}

      <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 gap-3 rounded-md border border-[#E9DDD0] bg-[#FDF8F3] p-4">
        <input
          required
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Showcase title (e.g., Main Road Pothole Repair)"
          className="rounded border border-[#DFCBB5] bg-white px-3 py-2 text-xs"
        />
        <input
          value={locality}
          onChange={(e) => setLocality(e.target.value)}
          placeholder="Locality / General area"
          className="rounded border border-[#DFCBB5] bg-white px-3 py-2 text-xs"
        />
        <input
          required
          value={departmentName}
          onChange={(e) => setDepartmentName(e.target.value)}
          placeholder="Department"
          className="rounded border border-[#DFCBB5] bg-white px-3 py-2 text-xs"
        />
        <input
          value={categoryName}
          onChange={(e) => setCategoryName(e.target.value)}
          placeholder="Category"
          className="rounded border border-[#DFCBB5] bg-white px-3 py-2 text-xs"
        />
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short public description"
          rows={2}
          className="md:col-span-2 rounded border border-[#DFCBB5] bg-white px-3 py-2 text-xs"
        />
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-[#2B2420]">
          Before Image (JPG/PNG/WebP)
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => setBeforeFile(e.target.files?.[0] ?? null)}
            className="text-xs font-normal"
          />
        </label>
        <label className="flex flex-col gap-1 text-[11px] font-semibold text-[#2B2420]">
          After Image (JPG/PNG/WebP)
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => setAfterFile(e.target.files?.[0] ?? null)}
            className="text-xs font-normal"
          />
        </label>
        <label className="flex items-center gap-2 text-xs text-[#2B2420]">
          <input type="checkbox" checked={runGemini} onChange={(e) => setRunGemini(e.target.checked)} />
          Run Gemini AI Before/After comparison automatically
        </label>
        <label className="flex items-center gap-2 text-xs text-[#2B2420]">
          <input
            type="checkbox"
            checked={permissionConfirmed}
            onChange={(e) => setPermissionConfirmed(e.target.checked)}
          />
          I confirm these images contain no unconsented private citizen PII
        </label>
        <div className="md:col-span-2">
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded bg-[#C24A18] hover:bg-[#A63D12] px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
            Save Showcase Draft
          </button>
        </div>
      </form>

      {loading ? (
        <div className="text-xs text-[#6B615A]">Loading showcases…</div>
      ) : items.length === 0 ? (
        <div className="text-xs text-[#6B615A] rounded border border-dashed border-[#DFCBB5] p-4 text-center">
          No repair showcases uploaded yet.
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {items.map((item) => (
            <div key={item.showcase_id} className="rounded-md border border-[#E9DDD0] bg-[#FDF8F3] p-4 space-y-3">
              <BeforeAfterSlider beforeUrl={item.before_url} afterUrl={item.after_url} title={item.title} />
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-[#15110E]">{item.title}</div>
                  <div className="text-[11px] text-[#6B615A]">
                    {item.department_name} · {item.locality} · {item.showcase_id}
                  </div>
                </div>
                <span
                  className={`rounded border px-2 py-0.5 text-[10px] font-bold uppercase ${
                    item.is_published
                      ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                      : "border-slate-300 bg-slate-100 text-slate-700"
                  }`}
                >
                  {item.is_published ? "Published" : "Draft"}
                </span>
              </div>
              {item.gemini_result && (
                <div className="rounded border border-[#E9DDD0] bg-white p-2.5 text-[11px] space-y-1">
                  <div className="font-semibold text-[#C24A18]">
                    Gemini ({item.gemini_result.model_name}): {item.gemini_result.assessment}
                  </div>
                  <p className="text-[#2B2420]">{item.gemini_result.comparison_summary}</p>
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busyId === item.showcase_id}
                  onClick={() => patchItem(item.showcase_id, { runGemini: true })}
                  className="inline-flex items-center gap-1 rounded border border-[#DFCBB5] bg-white hover:bg-[#F7ECDF] px-2.5 py-1.5 text-[11px] font-semibold text-[#2B2420] cursor-pointer"
                >
                  <Sparkles className="w-3 h-3 text-[#C24A18]" />
                  Run Gemini
                </button>
                <button
                  type="button"
                  disabled={busyId === item.showcase_id}
                  onClick={() =>
                    patchItem(item.showcase_id, {
                      isPublished: !item.is_published,
                      permissionConfirmed: true,
                    })
                  }
                  className="inline-flex items-center gap-1 rounded bg-[#2F6B4F] hover:bg-[#24543D] px-2.5 py-1.5 text-[11px] font-semibold text-white cursor-pointer"
                >
                  {item.is_published ? (
                    <>
                      <EyeOff className="w-3 h-3" /> Unpublish
                    </>
                  ) : (
                    <>
                      <Eye className="w-3 h-3" /> Publish to Landing
                    </>
                  )}
                </button>
                <button
                  type="button"
                  disabled={busyId === item.showcase_id}
                  onClick={() => deleteItem(item.showcase_id)}
                  className="inline-flex items-center gap-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 px-2.5 py-1.5 text-[11px] font-semibold text-rose-800 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" /> Delete
                </button>
              </div>
              {!item.permission_confirmed && (
                <div className="flex items-center gap-1 text-[10px] text-amber-800">
                  <CheckCircle2 className="w-3 h-3" />
                  Publishing confirms permission &amp; no unconsented PII.
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
