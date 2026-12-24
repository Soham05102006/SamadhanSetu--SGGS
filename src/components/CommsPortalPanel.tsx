"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Archive, CalendarCheck, CheckCircle2, Lock, Mail, MessageSquare, Plus, Reply, Send, ShieldCheck } from "lucide-react";
import { StaffLeavePanel } from "@/components/StaffLeavePanel";
import {
  decryptPrivateDirectMessage,
  encryptPrivateDirectMessage,
  ensureDeviceE2eeIdentity,
  type DeviceE2eeIdentity,
  type RemotePublicKeyRecord,
} from "@/lib/e2ee-crypto";
import { guardFormKeyDown } from "@/lib/keyboard";
import { REQUEST_CATEGORIES, REQUEST_STATUSES, type SessionContext, type UserAccountRecord } from "@/lib/types";

export function CommsPortalPanel({
  session,
  accounts,
  initialTab = "requests",
}: {
  session: SessionContext;
  accounts: UserAccountRecord[];
  initialTab?: "requests" | "communications" | "leave";
}) {
  const [tab, setTab] = useState<"requests" | "communications" | "leave">(initialTab);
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
  const [e2eeIdentity, setE2eeIdentity] = useState<DeviceE2eeIdentity | null>(null);
  const [decryptedMap, setDecryptedMap] = useState<Record<string, { subject: string; body: string; error?: string }>>({});
  const [commReplyText, setCommReplyText] = useState("");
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
      const rows = (data.items ?? []) as Record<string, unknown>[];
      setComms(rows);
      if (e2eeIdentity) {
        const nextMap: Record<string, { subject: string; body: string; error?: string }> = {};
        await Promise.all(
          rows.map(async (row) => {
            if (Number(row.is_e2ee) === 1 && row.ciphertext && row.iv && row.encrypted_keys_json) {
              const dec = await decryptPrivateDirectMessage({
                identity: e2eeIdentity,
                ciphertext: String(row.ciphertext),
                iv: String(row.iv),
                encryptedKeysJson: String(row.encrypted_keys_json),
              });
              nextMap[String(row.comm_id)] = dec.ok
                ? { subject: dec.subject, body: dec.body }
                : { subject: "[Encrypted Private Message]", body: dec.error, error: dec.error };
            }
          })
        );
        setDecryptedMap(nextMap);
      }
    }
  }, [commBox, commSearch, e2eeIdentity]);

  useEffect(() => {
    let active = true;
    async function initE2ee() {
      if (!session.userId || session.role === "CITIZEN") return;
      const id = await ensureDeviceE2eeIdentity(session.userId);
      if (!active || !id) return;
      setE2eeIdentity(id);
      if (!(session.isSupervisory && session.readOnly)) {
        await fetch("/api/comms/e2ee/keys", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            keyId: id.keyId,
            deviceLabel: id.deviceLabel,
            publicKeyJwk: id.publicKeyJwk,
            fingerprint: id.fingerprint,
          }),
        });
      }
    }
    void initE2ee();
    return () => {
      active = false;
    };
  }, [session.userId, session.role, session.isSupervisory, session.readOnly]);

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

  async function sendEncryptedDirectMessage(params: {
    recipientUserId: string;
    subject: string;
    body: string;
    parentCommId?: string;
  }) {
    const activeIdentity =
      e2eeIdentity ?? (session.userId ? await ensureDeviceE2eeIdentity(session.userId) : null);
    if (!activeIdentity) {
      return { ok: false as const, error: "Web Crypto E2EE is unavailable in this browser." };
    }
    const keysRes = await fetch(
      `/api/comms/e2ee/keys?userIds=${encodeURIComponent(`${params.recipientUserId},${session.userId}`)}`
    );
    const keysData = await keysRes.json();
    const allKeys = (keysData.keys ?? []) as RemotePublicKeyRecord[];
    const recipientKeys = allKeys.filter((k) => k.user_id === params.recipientUserId);
    if (recipientKeys.length === 0) {
      return {
        ok: false as const,
        error:
          "Recipient has not enrolled an E2EE device key yet. Ask them to open Requests & Comms once to initialize end-to-end encryption.",
      };
    }

    const senderHasCurrent = allKeys.some((k) => k.key_id === activeIdentity.keyId);
    const targetKeys: RemotePublicKeyRecord[] = senderHasCurrent
      ? allKeys
      : [
          ...allKeys,
          {
            key_id: activeIdentity.keyId,
            user_id: String(session.userId),
            device_label: activeIdentity.deviceLabel,
            public_key_jwk: JSON.stringify(activeIdentity.publicKeyJwk),
            fingerprint: activeIdentity.fingerprint,
          },
        ];

    const encrypted = await encryptPrivateDirectMessage({
      subject: params.subject,
      body: params.body,
      targetKeys,
    });

    const res = await fetch("/api/communications", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        commType: "DIRECT",
        recipientUserId: params.recipientUserId,
        parentCommId: params.parentCommId,
        isE2ee: true,
        subject: "[Encrypted Private Message]",
        body: "[END-TO-END ENCRYPTED]",
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        encryptedKeysJson: encrypted.encryptedKeysJson,
        senderFingerprint: activeIdentity.fingerprint,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      return { ok: false as const, error: data.error || "Failed to send encrypted message." };
    }
    return { ok: true as const, commId: String(data.commId) };
  }

  async function handleSendComm(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (newComm.commType === "DIRECT") {
        const targetId = newComm.recipientUserId || staffRecipients[0]?.user_id || "";
        if (!targetId) {
          setMsg({ type: "err", text: "Please select a recipient." });
          return;
        }
        const sent = await sendEncryptedDirectMessage({
          recipientUserId: targetId,
          subject: newComm.subject.trim(),
          body: newComm.body.trim(),
        });
        if (!sent.ok) {
          setMsg({ type: "err", text: sent.error });
        } else {
          setMsg({ type: "ok", text: `End-to-end encrypted message ${sent.commId} sent.` });
          setShowNewComm(false);
          setNewComm({ commType: "DIRECT", subject: "", body: "", recipientUserId: "" });
          await loadComms();
        }
        return;
      }

      const res = await fetch("/api/communications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...newComm,
          recipientUserId: undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setMsg({ type: "err", text: data.error || "Failed to send announcement." });
      } else {
        setMsg({ type: "ok", text: `Announcement ${data.commId} published.` });
        setShowNewComm(false);
        setNewComm({ commType: "DIRECT", subject: "", body: "", recipientUserId: "" });
        await loadComms();
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleReplyComm() {
    if (!selectedComm || !commReplyText.trim()) return;
    const isIncoming = String(selectedComm.sender_user_id) !== session.userId;
    const targetUserId = isIncoming
      ? String(selectedComm.sender_user_id)
      : String(selectedComm.recipient_user_id || "");
    if (!targetUserId) return;

    setBusy(true);
    setMsg(null);
    try {
      const dec = decryptedMap[String(selectedComm.comm_id)];
      const baseSubject = dec ? dec.subject : String(selectedComm.subject);
      const replySubject = baseSubject.startsWith("Re:") ? baseSubject : `Re: ${baseSubject}`;
      const sent = await sendEncryptedDirectMessage({
        recipientUserId: targetUserId,
        subject: replySubject,
        body: commReplyText.trim(),
        parentCommId: String(selectedComm.comm_id),
      });
      if (!sent.ok) {
        setMsg({ type: "err", text: sent.error });
      } else {
        setCommReplyText("");
        setMsg({ type: "ok", text: `Encrypted reply ${sent.commId} sent.` });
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
      <div className="bg-white rounded-lg border border-[#E2E8F0] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("requests")}
            className={`h-9 inline-flex items-center gap-1.5 px-3.5 rounded-md text-xs font-semibold ${
              tab === "requests"
                ? "bg-[#142B4A] text-white"
                : "bg-[#F8FAFC] text-[#142B4A] border border-[#E2E8F0]"
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5" />
            Requests
          </button>
          <button
            type="button"
            onClick={() => setTab("communications")}
            className={`h-9 inline-flex items-center gap-1.5 px-3.5 rounded-md text-xs font-semibold ${
              tab === "communications"
                ? "bg-[#142B4A] text-white"
                : "bg-[#F8FAFC] text-[#142B4A] border border-[#E2E8F0]"
            }`}
          >
            <Mail className="w-3.5 h-3.5" />
            Official Communications
          </button>
          {(session.role === "DEPT_OFFICER" || session.role === "CATEGORY_OFFICER") && (
            <button
              type="button"
              onClick={() => setTab("leave")}
              className={`h-9 inline-flex items-center gap-1.5 px-3.5 rounded-md text-xs font-semibold ${
                tab === "leave"
                  ? "bg-[#142B4A] text-white"
                  : "bg-[#F8FAFC] text-[#142B4A] border border-[#E2E8F0]"
              }`}
            >
              <CalendarCheck className="w-3.5 h-3.5" />
              Leave Applications
            </button>
          )}
        </div>

        {tab === "requests" ? (
          <button
            type="button"
            disabled={session.isSupervisory && session.readOnly}
            onClick={() => setShowNewReq((v) => !v)}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-md bg-[#142B4A] text-white text-xs font-semibold disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" />
            New Request
          </button>
        ) : tab === "communications" ? (
          <button
            type="button"
            disabled={session.isSupervisory && session.readOnly}
            onClick={() => setShowNewComm((v) => !v)}
            className="h-9 inline-flex items-center gap-1.5 px-3.5 rounded-md bg-[#142B4A] text-white text-xs font-semibold disabled:opacity-40"
          >
            <Plus className="w-3.5 h-3.5" />
            Compose Message
          </button>
        ) : null}
      </div>

      {msg && (
        <div
          className={`px-4 py-2.5 rounded-lg border text-xs font-semibold ${
            msg.type === "ok"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          {msg.text}
        </div>
      )}

      {tab === "requests" && showNewReq && (
        <form
          onSubmit={handleCreateRequest}
          onKeyDown={(e) => guardFormKeyDown(e, busy)}
          className="bg-white rounded-lg border border-[#E2E8F0] p-4 space-y-3 text-xs"
        >
          <div className="font-semibold text-sm text-[#172033]">Send Cross-Role Request</div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <input
              type="text"
              required
              placeholder="Subject"
              value={newReq.subject}
              onChange={(e) => setNewReq({ ...newReq, subject: e.target.value })}
              className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3"
            />
            <select
              aria-label="Request category"
              value={newReq.category}
              onChange={(e) => setNewReq({ ...newReq, category: e.target.value })}
              className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5"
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
              className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5"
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
                className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5"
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
              className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 disabled:opacity-60"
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
              className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5"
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
              className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3"
            />
            <input
              type="date"
              aria-label="Response deadline"
              value={newReq.deadline}
              onChange={(e) => setNewReq({ ...newReq, deadline: e.target.value })}
              className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3"
            />
          </div>
          <textarea
            required
            rows={3}
            placeholder="Describe your request..."
            value={newReq.description}
            onChange={(e) => setNewReq({ ...newReq, description: e.target.value })}
            className="w-full rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3"
          />
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="h-9 px-4 rounded-md bg-[#142B4A] text-white font-semibold">
              Send Request
            </button>
            <button type="button" onClick={() => setShowNewReq(false)} className="h-9 px-3 rounded-md border border-[#E2E8F0]">
              Cancel
            </button>
          </div>
        </form>
      )}

      {tab === "communications" && showNewComm && (
        <form
          onSubmit={handleSendComm}
          onKeyDown={(e) => guardFormKeyDown(e, busy)}
          className="bg-white rounded-lg border border-[#E2E8F0] p-4 space-y-3 text-xs"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="font-semibold text-sm text-[#172033]">
              {newComm.commType === "DIRECT"
                ? "Send End-to-End Encrypted Private Message"
                : "Publish Official Announcement"}
            </div>
            {newComm.commType === "DIRECT" && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-semibold">
                <Lock className="w-3 h-3" />
                E2EE: ECDH P-256 + AES-256-GCM
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              aria-label="Communication type"
              value={newComm.commType}
              onChange={(e) => setNewComm({ ...newComm, commType: e.target.value as "DIRECT" | "ANNOUNCEMENT" })}
              className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5"
            >
              <option value="DIRECT">Direct Message</option>
              {session.role === "ADMIN" && <option value="ANNOUNCEMENT">Admin Announcement (All Staff)</option>}
            </select>
            {newComm.commType === "DIRECT" && (
              <select
                aria-label="Recipient"
                value={newComm.recipientUserId || staffRecipients[0]?.user_id || ""}
                onChange={(e) => setNewComm({ ...newComm, recipientUserId: e.target.value })}
                className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-2.5"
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
              className="h-9 rounded-md border border-[#E2E8F0] bg-[#F8FAFC] px-3"
            />
          </div>
          <textarea
            required
            rows={3}
            placeholder="Write official message..."
            value={newComm.body}
            onChange={(e) => setNewComm({ ...newComm, body: e.target.value })}
            className="w-full rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-3"
          />
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className="h-9 px-4 rounded-md bg-[#142B4A] text-white font-semibold">
              Send Message
            </button>
            <button type="button" onClick={() => setShowNewComm(false)} className="h-9 px-3 rounded-md border border-[#E2E8F0]">
              Cancel
            </button>
          </div>
        </form>
      )}

      {tab === "leave" ? (
        <StaffLeavePanel session={session} />
      ) : tab === "requests" ? (
        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          <div className={`${selectedReq ? "xl:col-span-6" : "xl:col-span-12"} bg-white rounded-lg border border-[#E2E8F0] overflow-hidden`}>
            <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5 text-xs">
                {(session.role === "ADMIN" ? (["all", "inbox", "sent"] as const) : (["inbox", "sent"] as const)).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setReqBox(b)}
                    className={`h-7 px-2.5 rounded-lg font-semibold capitalize ${
                      reqBox === b ? "bg-[#142B4A] text-white" : "bg-white border border-[#E2E8F0] text-[#142B4A]"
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
                  className="h-7 rounded-lg border border-[#E2E8F0] bg-white px-2.5 w-36"
                />
                <select
                  aria-label="Filter request status"
                  value={reqStatus}
                  onChange={(e) => setReqStatus(e.target.value)}
                  className="h-7 rounded-lg border border-[#E2E8F0] bg-white px-2"
                >
                  <option value="ALL">All Statuses</option>
                  {REQUEST_STATUSES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>
            </div>
            <div className="divide-y divide-[#F1F5F9] text-xs">
              {requests.length === 0 ? (
                <div className="p-8 text-center text-[#64748B]">No requests found in this view.</div>
              ) : (
                requests.map((r) => (
                  <button
                    key={String(r.request_id)}
                    type="button"
                    onClick={() => openRequest(String(r.request_id))}
                    className="w-full text-left px-4 py-3 hover:bg-[#F8FAFC] flex flex-wrap items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-[#142B4A]">
                        {String(r.request_id)} • {String(r.subject)}
                      </div>
                      <div className="text-[11px] text-[#64748B]">
                        From {String(r.sender_name)} → {String(r.recipient_name)} • {String(r.category)}
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-[4px] bg-[#F1F5F9] text-[#142B4A] font-semibold text-[11px]">
                      {String(r.status)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>

          {selectedReq && (
            <div className="xl:col-span-6 bg-white rounded-lg border border-[#E2E8F0] p-4 space-y-3 text-xs">
              <div className="flex items-start justify-between gap-2 border-b border-[#F1F5F9] pb-2.5">
                <div>
                  <div className="font-bold text-sm text-[#172033]">
                    {String(selectedReq.request.request_id)} — {String(selectedReq.request.subject)}
                  </div>
                  <div className="text-[11px] text-[#64748B]">
                    {String(selectedReq.request.category)} • Priority: {String(selectedReq.request.priority)} • Status: {String(selectedReq.request.status)}
                    {selectedReq.request.related_grievance_id ? ` • Case: ${String(selectedReq.request.related_grievance_id)}` : ""}
                  </div>
                </div>
                <button type="button" onClick={() => setSelectedReq(null)} className="text-[#64748B] font-semibold">
                  Close
                </button>
              </div>

              <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                {selectedReq.messages.map((m) => (
                  <div key={String(m.message_id)} className="p-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0]">
                    <div className="font-semibold text-[#142B4A]">
                      {String(m.sender_name)} ({String(m.sender_role)})
                    </div>
                    <div className="text-[#172033] mt-0.5">{String(m.body)}</div>
                    <div className="text-[10px] text-[#64748B] mt-0.5">
                      {new Date(String(m.created_at)).toLocaleString()}
                    </div>
                  </div>
                ))}
              </div>

              {!(session.isSupervisory && session.readOnly) && (
                <div className="pt-2 border-t border-[#F1F5F9] space-y-2">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      placeholder="Write a reply..."
                      value={replyText}
                      onChange={(e) => setReplyText(e.target.value)}
                      className="flex-1 h-8 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5"
                    />
                    <button
                      type="button"
                      disabled={busy || !replyText.trim()}
                      onClick={() => handleReplyOrStatus()}
                      className="h-8 px-3 rounded-lg bg-[#142B4A] text-white font-semibold disabled:opacity-40 inline-flex items-center gap-1"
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
                        className="h-7 px-2.5 rounded-lg bg-[#F1F5F9] text-[#142B4A] border border-[#E2E8F0] font-semibold"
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
          <div className={`${selectedComm ? "xl:col-span-6" : "xl:col-span-12"} bg-white rounded-lg border border-[#E2E8F0] overflow-hidden`}>
            <div className="px-4 py-3 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap gap-1.5">
                {(["inbox", "unread", "sent", "announcements", "archived"] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setCommBox(b)}
                    className={`h-7 px-2.5 rounded-lg font-semibold capitalize ${
                      commBox === b ? "bg-[#142B4A] text-white" : "bg-white border border-[#E2E8F0] text-[#142B4A]"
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
                className="h-7 rounded-lg border border-[#E2E8F0] bg-white px-2.5 w-40"
              />
            </div>
            <div className="divide-y divide-[#F1F5F9] text-xs">
              {comms.length === 0 ? (
                <div className="p-8 text-center text-[#64748B]">No messages in this folder.</div>
              ) : (
                comms.map((c) => {
                  const id = String(c.comm_id);
                  const isE2ee = Number(c.is_e2ee) === 1;
                  const dec = decryptedMap[id];
                  const displaySubject = isE2ee ? (dec?.subject ?? "[Encrypted Private Message]") : String(c.subject);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        setSelectedComm(c);
                        if (!c.is_read && String(c.recipient_user_id) === session.userId) {
                          updateCommFlag(id, { is_read: true });
                        }
                      }}
                      className="w-full text-left px-4 py-3 hover:bg-[#F8FAFC] flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-[#142B4A] flex items-center gap-1.5">
                          {!c.is_read && <span className="w-2 h-2 rounded-full bg-emerald-600 shrink-0" />}
                          <span className="truncate">{displaySubject}</span>
                          {String(c.comm_type) === "ANNOUNCEMENT" ? (
                            <span className="px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200 text-[10px] font-semibold shrink-0">
                              Announcement
                            </span>
                          ) : isE2ee ? (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200 text-[10px] font-semibold shrink-0">
                              <Lock className="w-2.5 h-2.5" />
                              E2EE
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold shrink-0">
                              Legacy Plaintext
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#64748B]">
                          From {String(c.sender_name)} ({String(c.sender_role)})
                          {c.recipient_name ? ` → To ${String(c.recipient_name)}` : ""}
                        </div>
                      </div>
                      <span className="text-[11px] text-[#64748B] shrink-0">
                        {new Date(String(c.created_at)).toLocaleDateString()}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {selectedComm && (() => {
            const selId = String(selectedComm.comm_id);
            const isE2ee = Number(selectedComm.is_e2ee) === 1;
            const dec = decryptedMap[selId];
            const displaySubject = isE2ee
              ? (dec?.subject ?? "[Encrypted Private Message]")
              : String(selectedComm.subject);
            const displayBody = isE2ee
              ? (dec?.body ?? "Decrypting...")
              : String(selectedComm.body);

            return (
              <div className="xl:col-span-6 bg-white rounded-lg border border-[#E2E8F0] p-4 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2 border-b border-[#F1F5F9] pb-2.5">
                  <div>
                    <div className="font-bold text-sm text-[#172033] flex flex-wrap items-center gap-2">
                      <span>{displaySubject}</span>
                      {isE2ee && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-semibold">
                          <ShieldCheck className="w-3 h-3" />
                          End-to-End Encrypted
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-[#64748B] mt-0.5">
                      From {String(selectedComm.sender_name)} ({String(selectedComm.sender_role)})
                      {selectedComm.recipient_name ? ` → To ${String(selectedComm.recipient_name)}` : ""} •{" "}
                      {new Date(String(selectedComm.created_at)).toLocaleString()}
                    </div>
                    {selectedComm.sender_fingerprint ? (
                      <div className="text-[10px] text-emerald-700 font-mono mt-0.5">
                        Sender Key Fingerprint: {String(selectedComm.sender_fingerprint)}
                      </div>
                    ) : null}
                  </div>
                  <button type="button" onClick={() => setSelectedComm(null)} className="text-[#64748B] font-semibold">
                    Close
                  </button>
                </div>
                <p className="text-[#172033] leading-relaxed whitespace-pre-wrap">{displayBody}</p>
                {String(selectedComm.comm_type) === "DIRECT" && !(session.isSupervisory && session.readOnly) && (
                  <div className="pt-2 border-t border-[#F1F5F9] flex gap-2">
                    <input
                      type="text"
                      placeholder="Reply securely (E2EE)..."
                      value={commReplyText}
                      onChange={(e) => setCommReplyText(e.target.value)}
                      className="flex-1 h-8 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] px-2.5"
                    />
                    <button
                      type="button"
                      disabled={busy || !commReplyText.trim()}
                      onClick={() => void handleReplyComm()}
                      className="h-8 px-3 rounded-lg bg-[#142B4A] text-white font-semibold disabled:opacity-40 inline-flex items-center gap-1"
                    >
                      <Reply className="w-3 h-3" />
                      Reply
                    </button>
                  </div>
                )}
                <div className="flex gap-2 pt-2 border-t border-[#F1F5F9]">
                  <button
                    type="button"
                    onClick={() => updateCommFlag(selId, { is_read: true })}
                    className="h-7 px-2.5 rounded-lg bg-[#F1F5F9] text-[#142B4A] font-semibold inline-flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3 h-3" />
                    Mark Read
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      updateCommFlag(selId, { is_archived: true });
                      setSelectedComm(null);
                    }}
                    className="h-7 px-2.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] text-[#142B4A] font-semibold inline-flex items-center gap-1"
                  >
                    <Archive className="w-3 h-3" />
                    Archive
                  </button>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
