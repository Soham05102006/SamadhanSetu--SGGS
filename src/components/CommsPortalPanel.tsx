"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Archive, CheckCircle2, Mail, MessageSquare, Plus, Send } from "lucide-react";
import { REQUEST_CATEGORIES, REQUEST_STATUSES, type SessionContext, type UserAccountRecord } from "@/lib/types";

export function CommsPortalPanel({
  session,
  accounts,
  initialTab = "requests",
}: {
  session: SessionContext;
  accounts: UserAccountRecord[];
  initialTab?: "requests" | "communications";
}) {
  const [tab, setTab] = useState<"requests" | "communications">(initialTab);
  const [reqBox, setReqBox] = useState<"all" | "inbox" | "sent">(
    session.role === "ADMIN" ? "all" : "inbox"
  );
  const [reqStatus, setReqStatus] = useState("ALL");
  const [reqSearch, setReqSearch] = useState("");
  const [requests, setRequests] = useState<Record<string, unknown>[]>([]);
  const [selectedReq, setSelectedReq] = useState<{
    request: Record<string, unknown>;
    messages: Record<string, unknown>[];
  } | null>(null);
  const [replyText, setReplyText] = useState("");
  const [showNewReq, setShowNewReq] = useState(false);
  const [newReq, setNewReq] = useState({
    subject: "",
    description: "",
    category: REQUEST_CATEGORIES[0] as string,
    recipientUserId: "",
    priority: "MEDIUM",
    relatedGrievanceId: "",
    deadline: "",
  });

  const [commBox, setCommBox] = useState<"inbox" | "unread" | "sent" | "announcements" | "archived">("inbox");
  const [commSearch, setCommSearch] = useState("");
  const [comms, setComms] = useState<Record<string, unknown>[]>([]);
  const [selectedComm, setSelectedComm] = useState<Record<string, unknown> | null>(null);
  const [showNewComm, setShowNewComm] = useState(false);
  const [newComm, setNewComm] = useState({
    commType: "DIRECT" as "DIRECT" | "ANNOUNCEMENT",
    subject: "",
    body: "",
    recipientUserId: "",
  });

  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Dependent dropdown state for dynamic DB-backed Recipient selection
  const allowedRecipientRoles: Array<{ value: "DEPT_OFFICER" | "CATEGORY_OFFICER" | "ADMIN"; label: string }> =
    session.role === "ADMIN"
      ? [
          { value: "DEPT_OFFICER", label: "Departmental Officer" },
          { value: "CATEGORY_OFFICER", label: "Category Grievance Officer" },
        ]
      : session.role === "DEPT_OFFICER"
        ? [
            { value: "CATEGORY_OFFICER", label: "Category Grievance Officer" },
            { value: "ADMIN", label: "Admin" },
          ]
        : [
            { value: "DEPT_OFFICER", label: "Departmental Officer" },
            { value: "ADMIN", label: "Admin" },
          ];

  const [departments, setDepartments] = useState<Array<{ department_id: string; department_name: string }>>([]);
  const [recipientRole, setRecipientRole] = useState<"DEPT_OFFICER" | "CATEGORY_OFFICER" | "ADMIN">(
    allowedRecipientRoles[0].value
  );
  const [recipientDeptId, setRecipientDeptId] = useState<string>("ALL");
  const [dynamicRecipients, setDynamicRecipients] = useState<
    Array<{
      user_id: string;
      full_name: string;
      role: string;
      designation: string;
      departmentIds: string[];
      departmentNames: string[];
    }>
  >([]);
  const [loadingRecipients, setLoadingRecipients] = useState(false);

  useEffect(() => {
    fetch("/api/departments")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.departments) setDepartments(d.departments);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    let active = true;
    setLoadingRecipients(true);
    const params = new URLSearchParams({ mode: "request", role: recipientRole });
    if (recipientRole === "DEPT_OFFICER" && recipientDeptId !== "ALL") {
      params.set("departmentId", recipientDeptId);
    }
    fetch(`/api/comms/recipients?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : { recipients: [] }))
      .then((data) => {
        if (!active) return;
        const list = data.recipients ?? [];
        setDynamicRecipients(list);
        setNewReq((prev) => ({
          ...prev,
          recipientUserId: list.some((x: { user_id: string }) => x.user_id === prev.recipientUserId)
            ? prev.recipientUserId
            : list[0]?.user_id ?? "",
        }));
      })
      .finally(() => {
        if (active) setLoadingRecipients(false);
      });
    return () => {
      active = false;
    };
  }, [recipientRole, recipientDeptId]);

  const staffRecipients = accounts.filter(
    (a) => a.is_active && a.role !== "CITIZEN" && a.user_id !== session.userId
  );

  const loadRequests = useCallback(async () => {
    const params = new URLSearchParams({ box: reqBox, status: reqStatus });
    if (reqSearch.trim()) params.set("q", reqSearch.trim());
    const res = await fetch(`/api/requests?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setRequests(data.items ?? []);
    }
  }, [reqBox, reqStatus, reqSearch]);

  const loadComms = useCallback(async () => {
    const params = new URLSearchParams({ box: commBox });
    if (commSearch.trim()) params.set("q", commSearch.trim());
    const res = await fetch(`/api/communications?${params.toString()}`);
    if (res.ok) {
      const data = await res.json();
      setComms(data.items ?? []);
    }
  }, [commBox, commSearch]);

  useEffect(() => {
    if (tab === "requests") loadRequests();
    else loadComms();
  }, [tab, loadRequests, loadComms]);

  async function openRequest(id: string) {
    const res = await fetch(`/api/requests/${encodeURIComponent(id)}`);
    if (res.ok) {
      setSelectedReq(await res.json());
    }
  }

  async function handleCreateRequest(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newReq,
          recipientUserId: newReq.recipientUserId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Failed to send request." });
      } else {
        setMsg({ type: "ok", text: `Request ${data.requestId} sent.` });
        setShowNewReq(false);
        setNewReq({
          subject: "",
          description: "",
          category: REQUEST_CATEGORIES[0],
          recipientUserId: "",
          priority: "MEDIUM",
          relatedGrievanceId: "",
          deadline: "",
        });
        await loadRequests();
        await openRequest(data.requestId);
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleReplyOrStatus(status?: string) {
    if (!selectedReq) return;
    setBusy(true);
    setMsg(null);
    try {
      const id = String(selectedReq.request.request_id);
      const res = await fetch(`/api/requests/${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ replyText: replyText.trim() || undefined, status }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Failed to update request." });
      } else {
        setReplyText("");
        setSelectedReq(data);
        await loadRequests();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleSendComm(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/communications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newComm,
          recipientUserId:
            newComm.commType === "DIRECT"
              ? newComm.recipientUserId || staffRecipients[0]?.user_id || ""
              : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Failed to send message." });
      } else {
        setMsg({ type: "ok", text: `Communication ${data.commId} sent.` });
        setShowNewComm(false);
        setNewComm({ commType: "DIRECT", subject: "", body: "", recipientUserId: "" });
        await loadComms();
      }
    } finally {
      setBusy(false);
    }
  }

  async function updateCommFlag(commId: string, flags: { is_read?: boolean; is_archived?: boolean }) {
    await fetch(`/api/communications/${encodeURIComponent(commId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(flags),
    });
    await loadComms();
  }

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-[#cde4d8] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("requests")}
            className={`h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[10px] text-xs font-semibold ${
              tab === "requests"
                ? "bg-[#143d2b] text-white"
                : "bg-[#f4f9f6] text-[#143d2b] border border-[#cde4d8]"
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Requests
          </button>
          <button
            type="button"
            onClick={() => setTab("communications")}
            className={`h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[10px] text-xs font-semibold ${
              tab === "communications"
                ? "bg-[#143d2b] text-white"
                : "bg-[#f4f9f6] text-[#143d2b] border border-[#cde4d8]"
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            Official Communications
          </button>
        </div>

        {tab === "requests" ? (
          <button
            type="button"
            disabled={session.isSupervisory && session.readOnly}
            onClick={() => setShowNewReq((v) => !v)}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[10px] bg-[#143d2b] text-white text-xs font-semibold disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" />
            New Request
          </button>
        ) : (
          <button
            type="button"
            disabled={session.isSupervisory && session.readOnly}
            onClick={() => setShowNewComm((v) => !v)}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-[10px] bg-[#143d2b] text-white text-xs font-semibold disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" />
            Compose Message
          </button>
        )}
      </div>

      {msg && (
        <div
          className={`px-4 py-2.5 rounded-xl border text-xs font-semibold ${
            msg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {msg.text}
        </div>
      )}

      {tab === "requests" && showNewReq && (
        <form onSubmit={handleCreateRequest} className="bg-white rounded-xl border border-[#cde4d8] p-4 space-y-3 text-xs">
          <div className="font-semibold text-sm text-[#102a1e]">Send Cross-Role Request</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input
              type="text"
              required
              placeholder="Subject"
              value={newReq.subject}
              onChange={(e) => setNewReq({ ...newReq, subject: e.target.value })}
              className="h-9 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-3"
            />
            <select
              aria-label="Request category"
              value={newReq.category}
              onChange={(e) => setNewReq({ ...newReq, category: e.target.value })}
              className="h-9 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-2.5"
            >
              {REQUEST_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              aria-label="Recipient role"
              value={recipientRole}
              onChange={(e) => {
                const nextRole = e.target.value as "DEPT_OFFICER" | "CATEGORY_OFFICER" | "ADMIN";
                setRecipientRole(nextRole);
                setRecipientDeptId("ALL");
                setNewReq((prev) => ({ ...prev, recipientUserId: "" }));
              }}
              className="h-9 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-2.5"
            >
              {allowedRecipientRoles.map((r) => (
                <option key={r.value} value={r.value}>{r.label}</option>
              ))}
            </select>

            {recipientRole === "DEPT_OFFICER" && (
              <select
                aria-label="Recipient department"
                value={recipientDeptId}
                onChange={(e) => {
                  setRecipientDeptId(e.target.value);
                  setNewReq((prev) => ({ ...prev, recipientUserId: "" }));
                }}
                className="h-9 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-2.5"
              >
                <option value="ALL">All Departments</option>
                {departments.map((d) => (
                  <option key={d.department_id} value={d.department_id}>
                    {d.department_id} — {d.department_name}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Recipient officer"
              disabled={loadingRecipients || dynamicRecipients.length === 0}
              value={newReq.recipientUserId}
              onChange={(e) => setNewReq({ ...newReq, recipientUserId: e.target.value })}
              className="h-9 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-2.5 disabled:opacity-60"
            >
              {loadingRecipients ? (
                <option value="">Loading active officers...</option>
              ) : dynamicRecipients.length === 0 ? (
                <option value="">No active officers in this department</option>
              ) : (
                dynamicRecipients.map((a) => (
                  <option key={a.user_id} value={a.user_id}>
                    {a.full_name} ({a.user_id} · {a.departmentIds.join(", ") || a.designation})
                  </option>
                ))
              )}
            </select>
            <select
              aria-label="Priority"
              value={newReq.priority}
              onChange={(e) => setNewReq({ ...newReq, priority: e.target.value })}
              className="h-9 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-2.5"
            >
              <option value="LOW">LOW</option>
              <option value="MEDIUM">MEDIUM</option>
              <option value="HIGH">HIGH</option>
              <option value="CRITICAL">CRITICAL</option>
            </select>
            <input
              type="text"
              placeholder="Related Grievance ID (optional)"
              value={newReq.relatedGrievanceId}
              onChange={(e) => setNewReq({ ...newReq, relatedGrievanceId: e.target.value })}
              className="h-9 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-3"
            />
            <input
              type="date"
              aria-label="Response deadline"
              value={newReq.deadline}
              onChange={(e) => setNewReq({ ...newReq, deadline: e.target.value })}
              className="h-9 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-3"
            />
          </div>
          <textarea
            required
            rows={3}
            placeholder="Describe your request..."
            value={newReq.description}
            onChange={(e) => setNewReq({ ...newReq, description: e.target.value })}
            className="w-full rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] p-3"
          />
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="h-9 px-4 rounded-[10px] bg-[#143d2b] text-white font-semibold">
              Send Request
            </button>
            <button type="button" onClick={() => setShowNewReq(false)} className="h-9 px-3 rounded-[10px] border border-[#cde4d8]">
              Cancel
            </button>
          </div>
        </form>
      )}

      {tab === "communications" && showNewComm && (
        <form onSubmit={handleSendComm} className="bg-white rounded-xl border border-[#cde4d8] p-4 space-y-3 text-xs">
          <div className="font-semibold text-sm text-[#102a1e]">Send Official Communication</div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              aria-label="Communication type"
              value={newComm.commType}
              onChange={(e) => setNewComm({ ...newComm, commType: e.target.value as "DIRECT" | "ANNOUNCEMENT" })}
              className="h-9 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-2.5"
            >
              <option value="DIRECT">Direct Message</option>
              {session.role === "ADMIN" && <option value="ANNOUNCEMENT">Admin Announcement (All Staff)</option>}
            </select>
            {newComm.commType === "DIRECT" && (
              <select
                aria-label="Recipient"
                value={newComm.recipientUserId || staffRecipients[0]?.user_id || ""}
                onChange={(e) => setNewComm({ ...newComm, recipientUserId: e.target.value })}
                className="h-9 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-2.5"
              >
                {staffRecipients.map((a) => (
                  <option key={a.user_id} value={a.user_id}>
                    {a.full_name} ({a.role})
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              required
              placeholder="Subject"
              value={newComm.subject}
              onChange={(e) => setNewComm({ ...newComm, subject: e.target.value })}
              className="h-9 rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] px-3"
            />
          </div>
          <textarea
            required
            rows={3}
            placeholder="Write official message..."
            value={newComm.body}
            onChange={(e) => setNewComm({ ...newComm, body: e.target.value })}
            className="w-full rounded-[10px] border border-[#cde4d8] bg-[#f4f9f6] p-3"
          />
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="h-9 px-4 rounded-[10px] bg-[#143d2b] text-white font-semibold">
              Send Message
            </button>
            <button type="button" onClick={() => setShowNewComm(false)} className="h-9 px-3 rounded-[10px] border border-[#cde4d8]">
              Cancel
            </button>
          </div>
        </form>
      )}

      {tab === "requests" ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          <div className={`${selectedReq ? "xl:col-span-6" : "xl:col-span-12"} bg-white rounded-xl border border-[#cde4d8] overflow-hidden`}>
            <div className="px-4 py-3 bg-[#f4f9f6] border-b border-[#cde4d8] flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5 text-xs">
                {(session.role === "ADMIN" ? (["all", "inbox", "sent"] as const) : (["inbox", "sent"] as const)).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setReqBox(b)}
                    className={`h-7 px-2.5 rounded-lg font-semibold capitalize ${
                      reqBox === b ? "bg-[#143d2b] text-white" : "bg-white border border-[#cde4d8] text-[#143d2b]"
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>
              <div className="flex gap-2 text-xs">
                <input
                  type="text"
                  placeholder="Search requests..."
                  value={reqSearch}
                  onChange={(e) => setReqSearch(e.target.value)}
                  className="h-7 rounded-lg border border-[#cde4d8] bg-white px-2.5 w-36"
                />
                <select
                  aria-label="Filter request status"
                  value={reqStatus}
                  onChange={(e) => setReqStatus(e.target.value)}
                  className="h-7 rounded-lg border border-[#cde4d8] bg-white px-2"
                >
                  <option value="ALL">All Statuses</option>
                  {REQUEST_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="divide-y divide-[#e8f5ee] text-xs">
              {requests.length === 0 ? (
                <div className="p-8 text-center text-[#527061]">No requests found in this view.</div>
              ) : (
                requests.map((r) => (
                  <button
                    key={String(r.request_id)}
                    type="button"
                    onClick={() => openRequest(String(r.request_id))}
                    className="w-full text-left px-4 py-3 hover:bg-[#f4f9f6] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#143d2b]">
                        {String(r.request_id)} • {String(r.subject)}
                      </div>
                      <div className="text-[11px] text-[#527061]">
                        From {String(r.sender_name)} → {String(r.recipient_name)} • {String(r.category)}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-[#e8f5ee] text-[#143d2b] font-semibold text-[11px]">
                      {String(r.status)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          {selectedReq && (
            <div className="xl:col-span-6 bg-white rounded-xl border border-[#cde4d8] p-4 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2 border-b border-[#e8f5ee] pb-2.5">
                <div>
                  <div className="font-bold text-sm text-[#102a1e]">
                    {String(selectedReq.request.request_id)} — {String(selectedReq.request.subject)}
                  </div>
                  <div className="text-[11px] text-[#527061]">
                    {String(selectedReq.request.category)} • Priority: {String(selectedReq.request.priority)} • Status: {String(selectedReq.request.status)}
                    {selectedReq.request.related_grievance_id ? ` • Case: ${String(selectedReq.request.related_grievance_id)}` : ""}
                  </div>
                </div>
                <button type="button" onClick={() => setSelectedReq(null)} className="text-[#527061] font-semibold">
                  Close
                </button>
              </div>

              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {selectedReq.messages.map((m) => (
                  <div key={String(m.message_id)} className="p-2.5 rounded-lg bg-[#f4f9f6] border border-[#cde4d8]">
                    <div className="font-semibold text-[#143d2b]">
                      {String(m.sender_name)} ({String(m.sender_role)})
                    </div>
                    <div className="text-[#102a1e] mt-0.5">{String(m.body)}</div>
                    <div className="text-[10px] text-[#527061] mt-0.5">
                      {new Date(String(m.created_at)).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>

              {!(session.isSupervisory && session.readOnly) && (
                <div className="pt-2 border-t border-[#e8f5ee] space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Write a reply..."
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      className="flex-1 h-8 rounded-lg border border-[#cde4d8] bg-[#f4f9f6] px-2.5"
                    />
                    <button
                      type="button"
                      disabled={busy || !replyText.trim()}
                      onClick={() => handleReplyOrStatus()}
                      className="h-8 px-3 rounded-lg bg-[#143d2b] text-white font-semibold disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      <Send className="w-3 h-3" />
                      Reply
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(["Accepted", "In Progress", "Rejected", "Closed"] as const).map((st) => (
                      <button
                        key={st}
                        type="button"
                        disabled={busy}
                        onClick={() => handleReplyOrStatus(st)}
                        className="h-7 px-2.5 rounded-lg bg-[#e8f5ee] text-[#143d2b] border border-[#cde4d8] font-semibold"
                      >
                        Mark {st}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          <div className={`${selectedComm ? "xl:col-span-6" : "xl:col-span-12"} bg-white rounded-xl border border-[#cde4d8] overflow-hidden`}>
            <div className="px-4 py-3 bg-[#f4f9f6] border-b border-[#cde4d8] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap gap-1.5">
                {(["inbox", "unread", "sent", "announcements", "archived"] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setCommBox(b)}
                    className={`h-7 px-2.5 rounded-lg font-semibold capitalize ${
                      commBox === b ? "bg-[#143d2b] text-white" : "bg-white border border-[#cde4d8] text-[#143d2b]"
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>
              <input
                type="text"
                placeholder="Search messages..."
                value={commSearch}
                onChange={(e) => setCommSearch(e.target.value)}
                className="h-7 rounded-lg border border-[#cde4d8] bg-white px-2.5 w-40"
              />
            </div>
            <div className="divide-y divide-[#e8f5ee] text-xs">
              {comms.length === 0 ? (
                <div className="p-8 text-center text-[#527061]">No messages in this folder.</div>
              ) : (
                comms.map((c) => (
                  <button
                    key={String(c.comm_id)}
                    type="button"
                    onClick={() => {
                      setSelectedComm(c);
                      if (!c.is_read) updateCommFlag(String(c.comm_id), { is_read: true });
                    }}
                    className="w-full text-left px-4 py-3 hover:bg-[#f4f9f6] flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#143d2b] flex items-center gap-1.5">
                        {!c.is_read && <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />}
                        <span className="truncate">{String(c.subject)}</span>
                      </div>
                      <div className="text-[11px] text-[#527061]">
                        {String(c.comm_type)} • From {String(c.sender_name)} ({String(c.sender_role)})
                      </div>
                    </div>
                    <span className="text-[11px] text-[#527061] shrink-0">
                      {new Date(String(c.created_at)).toLocaleDateString()}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          {selectedComm && (
            <div className="xl:col-span-6 bg-white rounded-xl border border-[#cde4d8] p-4 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2 border-b border-[#e8f5ee] pb-2.5">
                <div>
                  <div className="font-bold text-sm text-[#102a1e]">{String(selectedComm.subject)}</div>
                  <div className="text-[11px] text-[#527061]">
                    From {String(selectedComm.sender_name)} • {new Date(String(selectedComm.created_at)).toLocaleString()}
                  </div>
                </div>
                <button type="button" onClick={() => setSelectedComm(null)} className="text-[#527061] font-semibold">
                  Close
                </button>
              </div>
              <p className="text-[#102a1e] leading-relaxed whitespace-pre-wrap">{String(selectedComm.body)}</p>
              <div className="flex gap-2 pt-2 border-t border-[#e8f5ee]">
                <button
                  type="button"
                  onClick={() => updateCommFlag(String(selectedComm.comm_id), { is_read: true })}
                  className="h-7 px-2.5 rounded-lg bg-[#e8f5ee] text-[#143d2b] font-semibold inline-flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3 h-3" />
                  Mark Read
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateCommFlag(String(selectedComm.comm_id), { is_archived: true });
                    setSelectedComm(null);
                  }}
                  className="h-7 px-2.5 rounded-lg bg-[#f4f9f6] border border-[#cde4d8] text-[#143d2b] font-semibold inline-flex items-center gap-1"
                >
                  <Archive className="w-3 h-3" />
                  Archive
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
