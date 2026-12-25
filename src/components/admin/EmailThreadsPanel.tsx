"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Archive,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Code2,
  Download,
  Forward,
  Inbox,
  Mail,
  MailOpen,
  Paperclip,
  RefreshCw,
  Reply,
  ReplyAll,
  Search,
  Send,
  Star,
  Trash2,
} from "lucide-react";
import type { EmailFolderKey } from "@/lib/email-sync-service";

interface EmailAttachmentMeta {
  attachment_id: string;
  filename: string;
  content_type: string;
  size_bytes: number;
  is_inline?: boolean;
}

interface EmailMsgRow {
  email_id: string;
  thread_id: string;
  direction: "OUTBOUND" | "INBOUND";
  sender_email: string;
  sender_name: string;
  recipient_email: string;
  recipient_name: string;
  cc_emails?: string;
  subject: string;
  body_text: string;
  html_body_sanitized?: string | null;
  raw_headers_json?: string;
  attachments_json?: string;
  is_read: number;
  is_starred?: number;
  folder?: string;
  matched_status: string;
  sync_status: string;
  received_at: string;
  sent_at?: string | null;
}

interface EmailThreadItem {
  threadId: string;
  subject: string;
  folder: string;
  matchedStatus: string;
  unreadCount: number;
  isStarred: boolean;
  lastActivity: string;
  latestPreview: string;
  latestSender: string;
  participants: string[];
  messages: EmailMsgRow[];
}

interface CheckpointInfo {
  folder: string;
  imap_mailbox: string;
  total_remote: number;
  last_sync_at: string | null;
  last_status: string | null;
}

const FOLDER_LABELS: Record<string, string> = {
  ALL: "All Mail",
  INBOX: "Inbox",
  SENT: "Sent",
  STARRED: "Starred",
  DRAFTS: "Drafts",
  IMPORTANT: "Important",
  SPAM: "Spam",
  TRASH: "Trash",
  ARCHIVED: "Archived",
};

function parseAttachments(raw?: string): EmailAttachmentMeta[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function EmailThreadsPanel({
  onToast,
}: {
  onToast: (type: "ok" | "err", text: string) => void;
}) {
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncStatusText, setSyncStatusText] = useState<string | null>(null);
  const [threads, setThreads] = useState<EmailThreadItem[]>([]);
  const [totalThreads, setTotalThreads] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize] = useState(25);
  const [checkpoints, setCheckpoints] = useState<CheckpointInfo[]>([]);
  const [folderCounts, setFolderCounts] = useState<Record<string, { total: number; unread: number }>>({});
  const [syncLogs, setSyncLogs] = useState<Array<Record<string, unknown>>>([]);
  const [imapConfigured, setImapConfigured] = useState(false);
  const [accountEmail, setAccountEmail] = useState<string | null>(null);

  const [activeFolder, setActiveFolder] = useState<EmailFolderKey | "ALL">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedThreadId, setSelectedThreadId] = useState<string | null>(null);
  const [expandedMsgIds, setExpandedMsgIds] = useState<Record<string, boolean>>({});
  const [showTechHeadersIds, setShowTechHeadersIds] = useState<Record<string, boolean>>({});

  const [composerMode, setComposerMode] = useState<"REPLY" | "REPLY_ALL" | "FORWARD">("REPLY");
  const [forwardTo, setForwardTo] = useState("");
  const [ccInput, setCcInput] = useState("");
  const [replyBody, setReplyBody] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  const loadThreads = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({
        folder: activeFolder,
        page: String(page),
        pageSize: String(pageSize),
      });
      if (searchQuery.trim()) params.set("q", searchQuery.trim());
      const res = await fetch(`/api/admin/communications/sync?${params.toString()}`, {
        cache: "no-store",
      });
      const json = await res.json();
      if (res.ok) {
        setThreads(json.threads ?? []);
        setTotalThreads(Number(json.totalThreads ?? 0));
        setCheckpoints(json.checkpoints ?? []);
        setFolderCounts(json.folderCounts ?? {});
        setSyncLogs(json.syncLogs ?? []);
        setImapConfigured(Boolean(json.imapConfigured));
        setAccountEmail(json.accountEmail ?? null);
        if (!selectedThreadId && json.threads?.length > 0) {
          setSelectedThreadId(json.threads[0].threadId);
        }
      }
    } catch {
      onToast("err", "Failed to load email conversation threads.");
    } finally {
      setLoading(false);
    }
  }, [activeFolder, page, pageSize, searchQuery, onToast, selectedThreadId]);

  useEffect(() => {
    void loadThreads();
  }, [loadThreads]);

  // Real-time background inbox delta sync every 15 seconds when IMAP is configured & tab is visible
  useEffect(() => {
    if (!imapConfigured) return;
    const runBgSync = async () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      if (syncing) return;
      try {
        const res = await fetch("/api/admin/communications/sync", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "SYNC",
            folder: activeFolder === "ALL" ? "INBOX" : activeFolder,
            pageSize: 20,
          }),
        });
        if (res.ok) {
          const j = await res.json().catch(() => ({}));
          if ((j.fetchedCount ?? 0) > 0 || (j.updatedCount ?? 0) > 0) {
            await loadThreads();
          }
        }
      } catch {
        // silent background poll
      }
    };
    const timer = setInterval(() => {
      void runBgSync();
    }, 15_000);
    return () => clearInterval(timer);
  }, [imapConfigured, activeFolder, syncing, loadThreads]);

  const activeThread = useMemo(
    () => threads.find((t) => t.threadId === selectedThreadId) ?? threads[0] ?? null,
    [threads, selectedThreadId]
  );

  useEffect(() => {
    if (!activeThread || activeThread.messages.length === 0) return;
    const latestId = activeThread.messages[activeThread.messages.length - 1].email_id;
    setExpandedMsgIds({ [latestId]: true });
    setComposerMode("REPLY");
    setForwardTo("");
    setCcInput("");
  }, [activeThread]);

  async function handleSync(loadOlder = false) {
    if (syncing) return;
    setSyncing(true);
    setSyncStatusText(
      loadOlder
        ? "Connecting to provider to fetch older messages..."
        : "Connecting to email provider and synchronizing folders..."
    );
    try {
      const res = await fetch("/api/admin/communications/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: loadOlder ? "LOAD_OLDER" : "SYNC",
          folder: activeFolder,
          pageSize: 25,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setSyncStatusText(`Synchronization failed: ${json.error || "Unknown error"}`);
        onToast("err", json.error || "Email synchronization failed.");
      } else {
        const msg = `Sync completed: ${json.fetchedCount ?? 0} new, ${json.updatedCount ?? 0} updated (${new Date(json.syncedAt).toLocaleTimeString()}).`;
        setSyncStatusText(msg);
        onToast("ok", msg);
        await loadThreads();
      }
    } catch {
      setSyncStatusText("Synchronization failed due to network error.");
      onToast("err", "Network error during email sync.");
    } finally {
      setSyncing(false);
    }
  }

  async function selectThread(t: EmailThreadItem) {
    setSelectedThreadId(t.threadId);
    if (t.unreadCount > 0) {
      await fetch("/api/admin/communications/sync", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ threadId: t.threadId, is_read: true }),
      });
      await loadThreads();
    }
  }

  async function updateThreadFlag(payload: { is_read?: boolean; is_starred?: boolean; folder?: EmailFolderKey }) {
    if (!activeThread) return;
    await fetch("/api/admin/communications/sync", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ threadId: activeThread.threadId, ...payload }),
    });
    await loadThreads();
  }

  async function handleSendComposer(e: React.FormEvent) {
    e.preventDefault();
    if (!activeThread || !replyBody.trim()) return;
    const latestInbound =
      [...activeThread.messages].reverse().find((m) => m.direction === "INBOUND") ??
      activeThread.messages[activeThread.messages.length - 1];

    const toEmail =
      composerMode === "FORWARD"
        ? forwardTo.trim()
        : latestInbound.direction === "INBOUND"
          ? latestInbound.sender_email
          : latestInbound.recipient_email;
    const toName =
      composerMode === "FORWARD"
        ? forwardTo.trim()
        : latestInbound.direction === "INBOUND"
          ? latestInbound.sender_name
          : latestInbound.recipient_name;

    if (!toEmail) {
      onToast("err", "Please specify a recipient email address.");
      return;
    }

    setSendingReply(true);
    try {
      const res = await fetch("/api/admin/communications/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: composerMode,
          threadId: activeThread.threadId,
          toEmail,
          toName,
          ccEmails: composerMode === "REPLY_ALL" ? ccInput || latestInbound.cc_emails : undefined,
          subject: activeThread.subject,
          body: replyBody.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        onToast("err", json.error || "Failed to send email.");
      } else {
        setReplyBody("");
        setForwardTo("");
        onToast("ok", `${composerMode} sent to ${toEmail} and saved to Sent.`);
        await loadThreads();
      }
    } catch {
      onToast("err", "Network error sending email.");
    } finally {
      setSendingReply(false);
    }
  }

  // Only show folders supported by provider checkpoints or having local messages
  const availableFolders = useMemo(() => {
    const keys = new Set<string>(["ALL", "INBOX", "SENT", "STARRED"]);
    for (const cp of checkpoints) keys.add(cp.folder);
    for (const f of Object.keys(folderCounts)) keys.add(f);
    const ordered: Array<EmailFolderKey | "ALL"> = [
      "ALL",
      "INBOX",
      "SENT",
      "STARRED",
      "DRAFTS",
      "IMPORTANT",
      "SPAM",
      "TRASH",
      "ARCHIVED",
    ];
    return ordered.filter((k) => keys.has(k));
  }, [checkpoints, folderCounts]);

  const totalPages = Math.max(1, Math.ceil(totalThreads / pageSize));

  return (
    <div className="space-y-4">
      {/* Top Toolbar */}
      <div className="bg-white rounded-lg border border-[#E2E8F0] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-[#142B4A] flex items-center gap-2">
              <Mail className="w-4 h-4 text-[#2563EB]" />
              Email Inbox &amp; Conversation Threads
              {accountEmail && (
                <span className="px-2 py-0.5 rounded bg-slate-100 text-[11px] font-mono text-[#334155]">
                  {accountEmail}
                </span>
              )}
            </h2>
            <p className="text-[11px] text-[#64748B] mt-0.5">
              {imapConfigured
                ? "IMAP/SMTP connected with full MIME decoding, HTML sanitization, and thread synchronization."
                : "Configure SMTP/IMAP credentials in server environment to synchronize inbox messages."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                placeholder="Search sender, subject, body..."
                className="h-8 pl-8 pr-3 rounded-lg border border-slate-200 text-xs text-[#172B4D] w-56"
              />
            </div>
            <button
              type="button"
              onClick={() => void loadThreads()}
              className="h-8 px-3 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#142B4A] inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSync(false)}
              className="h-8 px-3.5 rounded-lg bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? "animate-spin" : ""}`} />
              {syncing ? "Syncing..." : "Sync Inbox"}
            </button>
            <button
              type="button"
              disabled={syncing}
              onClick={() => void handleSync(true)}
              className="h-8 px-3 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-[#142B4A] disabled:opacity-50"
            >
              Load Older
            </button>
          </div>
        </div>

        {syncStatusText && (
          <div className="text-[11px] font-medium px-3 py-1.5 rounded bg-slate-50 border border-slate-200 text-[#334155]">
            {syncStatusText}
          </div>
        )}
      </div>

      {/* Main Split Email Workspace */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        {/* Left Panel: Folders + Conversation List */}
        <div className="xl:col-span-5 min-w-0 bg-white rounded-lg border border-[#E2E8F0] overflow-hidden flex flex-col">
          {/* Folder Pills */}
          <div className="p-2.5 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap gap-1.5">
            {availableFolders.map((f) => {
              const countInfo = folderCounts[f];
              const unread = countInfo?.unread ?? 0;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => {
                    setActiveFolder(f);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1.5 transition ${
                    activeFolder === f
                      ? "bg-[#142B4A] text-white"
                      : "bg-white border border-slate-200 text-[#334155] hover:bg-slate-100"
                  }`}
                >
                  <span>{FOLDER_LABELS[f] ?? f}</span>
                  {unread > 0 && (
                    <span className="px-1.5 py-0.2 rounded-full bg-rose-600 text-white text-[10px]">
                      {unread}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Thread List */}
          {loading ? (
            <div className="p-8 text-center text-xs text-[#64748B]">Loading conversations...</div>
          ) : threads.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#64748B] space-y-2">
              <Inbox className="w-7 h-7 mx-auto text-slate-400" />
              <div>No emails in this folder yet.</div>
              <div>Click &ldquo;Sync Inbox&rdquo; to fetch messages from your mail provider.</div>
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[600px] overflow-y-auto">
              {threads.map((t) => {
                const isSelected = t.threadId === activeThread?.threadId;
                return (
                  <button
                    key={t.threadId}
                    type="button"
                    onClick={() => void selectThread(t)}
                    className={`w-full text-left p-3.5 hover:bg-slate-50 transition ${
                      isSelected ? "bg-blue-50/70 border-l-4 border-l-[#2563EB]" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span
                        className={`truncate ${
                          t.unreadCount > 0 ? "font-bold text-[#142B4A]" : "font-semibold text-[#334155]"
                        }`}
                      >
                        {t.latestSender}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {t.isStarred && <Star className="w-3 h-3 fill-amber-400 text-amber-500" />}
                        <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[10px] font-semibold text-[#475569]">
                          {t.messages.length}
                        </span>
                        <span className="text-[10px] text-[#64748B]">
                          {new Date(t.lastActivity).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                    <div
                      className={`text-xs mt-1 truncate ${
                        t.unreadCount > 0 ? "font-bold text-[#172B4D]" : "font-medium text-[#172B4D]"
                      }`}
                    >
                      {t.subject}
                    </div>
                    <div className="text-[11px] text-[#64748B] mt-0.5 line-clamp-1">
                      {t.latestPreview || "(No text preview)"}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {totalThreads > pageSize && (
            <div className="px-3 py-2 bg-[#F8FAFC] border-t border-[#E2E8F0] flex items-center justify-between text-xs">
              <span className="text-[#64748B]">
                Page {page} of {totalPages}
              </span>
              <div className="flex gap-1">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="p-1 rounded border border-slate-200 bg-white disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                  className="p-1 rounded border border-slate-200 bg-white disabled:opacity-40"
                >
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Panel: Selected Email Viewer & Composer */}
        <div className="xl:col-span-7 min-w-0 bg-white rounded-lg border border-[#E2E8F0] overflow-hidden flex flex-col">
          {!activeThread ? (
            <div className="p-12 text-center text-xs text-[#64748B]">
              Select a conversation from the left panel to read decoded messages and reply.
            </div>
          ) : (
            <div className="flex flex-col">
              {/* Viewer Header */}
              <div className="p-4 bg-[#F8FAFC] border-b border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="font-mono font-bold text-[#2563EB]">{activeThread.threadId}</span>
                    <span className="px-2 py-0.5 rounded bg-slate-200 text-[#142B4A] font-semibold">
                      {activeThread.folder}
                    </span>
                    <span className="text-[#64748B]">{activeThread.messages.length} message(s)</span>
                  </div>
                  <h3 className="text-sm font-bold text-[#142B4A] mt-1">{activeThread.subject}</h3>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => void updateThreadFlag({ is_starred: !activeThread.isStarred })}
                    title="Star conversation"
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs inline-flex items-center gap-1"
                  >
                    <Star
                      className={`w-3.5 h-3.5 ${
                        activeThread.isStarred ? "fill-amber-400 text-amber-500" : "text-slate-500"
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => void updateThreadFlag({ is_read: activeThread.unreadCount > 0 })}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#142B4A] inline-flex items-center gap-1"
                  >
                    <MailOpen className="w-3.5 h-3.5" />
                    {activeThread.unreadCount > 0 ? "Mark Read" : "Mark Unread"}
                  </button>
                  <button
                    type="button"
                    onClick={() => void updateThreadFlag({ folder: "ARCHIVED" })}
                    className="h-8 px-2.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-[#142B4A] inline-flex items-center gap-1"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    Archive
                  </button>
                  <button
                    type="button"
                    onClick={() => void updateThreadFlag({ folder: "TRASH" })}
                    className="h-8 px-2.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-800 inline-flex items-center gap-1"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {/* Chronological Messages */}
              <div className="p-4 space-y-3 max-h-[460px] overflow-y-auto">
                {activeThread.messages.map((m) => {
                  const isExpanded = Boolean(expandedMsgIds[m.email_id]);
                  const showTech = Boolean(showTechHeadersIds[m.email_id]);
                  const attachments = parseAttachments(m.attachments_json).filter((a) => !a.is_inline);
                  return (
                    <div
                      key={m.email_id}
                      className={`rounded-lg border ${
                        m.direction === "INBOUND"
                          ? "border-slate-200 bg-white"
                          : "border-blue-200 bg-blue-50/30"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedMsgIds((prev) => ({ ...prev, [m.email_id]: !prev[m.email_id] }))
                        }
                        className="w-full text-left p-3 flex flex-wrap items-center justify-between gap-2 hover:bg-slate-50/70"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-[#142B4A] flex flex-wrap items-center gap-1.5">
                            <span>{m.sender_name}</span>
                            <span className="font-normal text-[#64748B]">&lt;{m.sender_email}&gt;</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                m.direction === "INBOUND"
                                  ? "bg-emerald-50 text-emerald-800"
                                  : "bg-blue-100 text-blue-800"
                              }`}
                            >
                              {m.direction === "INBOUND" ? "Received" : "Sent"}
                            </span>
                          </div>
                          {!isExpanded && (
                            <div className="text-[11px] text-[#64748B] truncate mt-0.5">
                              {m.body_text.slice(0, 120)}
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2 text-[11px] text-[#64748B] shrink-0">
                          <span>{new Date(m.received_at).toLocaleString()}</span>
                          {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                        </div>
                      </button>

                      {isExpanded && (
                        <div className="px-4 pb-4 pt-2 border-t border-slate-100 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#64748B]">
                            <div>
                              <div>
                                <strong>To:</strong> {m.recipient_name} &lt;{m.recipient_email}&gt;
                              </div>
                              {m.cc_emails && (
                                <div>
                                  <strong>CC:</strong> {m.cc_emails}
                                </div>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                setShowTechHeadersIds((prev) => ({
                                  ...prev,
                                  [m.email_id]: !prev[m.email_id],
                                }))
                              }
                              className="px-2 py-1 rounded border border-slate-200 bg-slate-50 text-[10px] font-semibold text-[#475569] inline-flex items-center gap-1"
                            >
                              <Code2 className="w-3 h-3" />
                              {showTech ? "Hide Technical Details" : "View Technical Details"}
                            </button>
                          </div>

                          {showTech && (
                            <pre className="p-2.5 rounded bg-slate-900 text-slate-100 text-[10px] overflow-x-auto max-h-40">
                              {m.raw_headers_json || "{}"}
                            </pre>
                          )}

                          {/* Rendered Sanitized HTML or Clean Plain Text */}
                          <div className="rounded-lg border border-slate-100 bg-white p-3.5 text-sm text-[#172B4D] leading-relaxed overflow-x-auto">
                            {m.html_body_sanitized ? (
                              <div
                                className="prose prose-sm max-w-none break-words [&_a]:text-blue-600 [&_a]:underline [&_table]:border-collapse [&_td]:border [&_td]:border-slate-200 [&_td]:p-1.5 [&_th]:border [&_th]:border-slate-200 [&_th]:p-1.5"
                                dangerouslySetInnerHTML={{ __html: m.html_body_sanitized }}
                              />
                            ) : (
                              <div className="whitespace-pre-wrap break-words text-[13px]">
                                {m.body_text || "(Empty message body)"}
                              </div>
                            )}
                          </div>

                          {attachments.length > 0 && (
                            <div className="space-y-1.5">
                              <div className="text-[11px] font-bold text-[#142B4A] flex items-center gap-1">
                                <Paperclip className="w-3.5 h-3.5" />
                                Attachments ({attachments.length})
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {attachments.map((att) => (
                                  <a
                                    key={att.attachment_id}
                                    href={`/api/admin/communications/attachments/${encodeURIComponent(att.attachment_id)}`}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-medium text-[#142B4A] inline-flex items-center gap-1.5"
                                  >
                                    <Download className="w-3.5 h-3.5 text-[#2563EB]" />
                                    <span>{att.filename}</span>
                                    <span className="text-[10px] text-[#64748B]">
                                      ({Math.max(1, Math.round(att.size_bytes / 1024))} KB)
                                    </span>
                                  </a>
                                ))}
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Reply / Reply All / Forward Composer */}
              <form
                onSubmit={(e) => void handleSendComposer(e)}
                className="p-4 bg-[#F8FAFC] border-t border-[#E2E8F0] space-y-2.5"
              >
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      ["REPLY", "Reply", Reply],
                      ["REPLY_ALL", "Reply All", ReplyAll],
                      ["FORWARD", "Forward", Forward],
                    ] as const
                  ).map(([mode, label, Icon]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setComposerMode(mode)}
                      className={`h-7 px-2.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 ${
                        composerMode === mode
                          ? "bg-[#142B4A] text-white"
                          : "bg-white border border-slate-200 text-[#334155]"
                      }`}
                    >
                      <Icon className="w-3 h-3" />
                      {label}
                    </button>
                  ))}
                </div>

                {composerMode === "FORWARD" && (
                  <input
                    type="email"
                    value={forwardTo}
                    onChange={(e) => setForwardTo(e.target.value)}
                    placeholder="Forward to email address..."
                    required
                    className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                  />
                )}
                {composerMode === "REPLY_ALL" && (
                  <input
                    type="text"
                    value={ccInput}
                    onChange={(e) => setCcInput(e.target.value)}
                    placeholder="CC email addresses (comma-separated, optional)..."
                    className="w-full h-8 rounded-lg border border-slate-300 bg-white px-2.5 text-xs"
                  />
                )}

                <textarea
                  rows={3}
                  value={replyBody}
                  onChange={(e) => setReplyBody(e.target.value)}
                  placeholder={`Write your ${composerMode.toLowerCase().replace("_", " ")} message...`}
                  className="w-full rounded-lg border border-slate-300 bg-white p-2.5 text-xs text-[#172B4D]"
                />
                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={sendingReply || !replyBody.trim()}
                    className="h-8 px-4 rounded-lg bg-[#142B4A] hover:bg-[#1D3B63] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    {sendingReply ? "Sending..." : `Send ${composerMode.replace("_", " ")}`}
                  </button>
                </div>
              </form>
            </div>
          )}
        </div>
      </div>

      {/* Sync Logs */}
      {syncLogs.length > 0 && (
        <div className="bg-white rounded-lg border border-[#E2E8F0] p-4 space-y-1.5">
          <div className="text-xs font-bold text-[#142B4A]">Recent Synchronization Logs</div>
          {syncLogs.slice(0, 4).map((l) => (
            <div key={String(l.sync_id)} className="text-[11px] text-[#475569] flex flex-wrap justify-between gap-2">
              <span>
                <strong>{String(l.sync_id)}</strong> • {String(l.status)} — New: {Number(l.fetched_count ?? 0)}, Updated:{" "}
                {Number(l.updated_count ?? 0)}, Matched: {Number(l.matched_count ?? 0)}, Unmatched:{" "}
                {Number(l.unmatched_count ?? 0)}
                {l.error_message ? ` • ${String(l.error_message)}` : ""}
              </span>
              <span className="text-[#64748B]">{new Date(String(l.created_at)).toLocaleString()}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
