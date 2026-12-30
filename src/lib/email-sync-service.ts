import crypto from "node:crypto";
import tls from "node:tls";
import { simpleParser, type AddressObject } from "mailparser";
import sanitizeHtml from "sanitize-html";
import { getDb } from "./db";
import { recordSystemAuditEvent } from "./grievance-service";
import { sendEmailSmart } from "./mail-transport";
import { EMAIL_ATTACHMENTS_BUCKET, uploadStorageObject } from "./supabase";
import type { SessionContext } from "./types";

export type EmailFolderKey =
  | "INBOX"
  | "SENT"
  | "DRAFTS"
  | "STARRED"
  | "IMPORTANT"
  | "SPAM"
  | "TRASH"
  | "ARCHIVED";

const globalForSync = globalThis as typeof globalThis & { __emailSyncActive?: boolean };

function resolveImapConfig() {
  const smtpHost = process.env.SMTP_HOST?.trim() || "";
  const imapHost =
    process.env.IMAP_HOST?.trim() ||
    (smtpHost.startsWith("smtp.") ? `imap.${smtpHost.slice(5)}` : smtpHost);
  const imapPort = Number(process.env.IMAP_PORT || 993);
  const imapUser = process.env.IMAP_USER?.trim() || process.env.SMTP_USER?.trim() || "";
  const imapPass = process.env.IMAP_PASS?.trim() || process.env.SMTP_PASS?.trim() || "";
  return {
    configured: Boolean(imapHost && imapUser && imapPass),
    host: imapHost,
    port: imapPort,
    user: imapUser,
    pass: imapPass,
  };
}

export function sanitizeEmailHtml(rawHtml: string): string {
  return sanitizeHtml(rawHtml, {
    allowedTags: [
      "p", "br", "strong", "b", "em", "i", "u", "s", "strike",
      "h1", "h2", "h3", "h4", "h5", "h6",
      "ul", "ol", "li", "blockquote", "pre", "code", "hr",
      "table", "thead", "tbody", "tfoot", "tr", "th", "td",
      "a", "img", "div", "span", "font", "center",
    ],
    allowedAttributes: {
      a: ["href", "title", "target", "rel"],
      img: ["src", "alt", "title", "width", "height"],
      td: ["colspan", "rowspan", "align", "valign"],
      th: ["colspan", "rowspan", "align", "valign"],
      div: ["align"],
      p: ["align"],
      span: ["title"],
      font: ["color", "size"],
    },
    allowedSchemes: ["http", "https", "mailto", "cid"],
    allowedSchemesAppliedToAttributes: ["href", "src"],
    transformTags: {
      a: sanitizeHtml.simpleTransform("a", {
        target: "_blank",
        rel: "noopener noreferrer nofollow",
      }),
    },
    disallowedTagsMode: "discard",
  });
}

function formatAddressList(addr?: AddressObject | AddressObject[] | null): Array<{ name: string; email: string }> {
  if (!addr) return [];
  const list = Array.isArray(addr) ? addr : [addr];
  const out: Array<{ name: string; email: string }> = [];
  for (const item of list) {
    for (const v of item.value ?? []) {
      if (v.address) {
        out.push({
          name: (v.name || v.address).trim(),
          email: v.address.trim().toLowerCase(),
        });
      }
    }
  }
  return out;
}

export async function parseMimeMessage(rawBuffer: Buffer): Promise<{
  messageId: string;
  inReplyTo: string | null;
  references: string | null;
  fromName: string;
  fromEmail: string;
  toName: string;
  toEmail: string;
  ccEmails: string;
  bccEmails: string;
  subject: string;
  dateIso: string;
  textBody: string;
  htmlBodySanitized: string | null;
  rawHeaders: Record<string, string>;
  attachments: Array<{
    filename: string;
    contentType: string;
    sizeBytes: number;
    contentId: string | null;
    isInline: boolean;
    content: Buffer;
  }>;
}> {
  const parsed = await simpleParser(rawBuffer);
  const fromList = formatAddressList(parsed.from);
  const toList = formatAddressList(parsed.to);
  const ccList = formatAddressList(parsed.cc);
  const bccList = formatAddressList(parsed.bcc);

  const from = fromList[0] ?? { name: "Unknown Sender", email: "unknown@unknown" };
  const to = toList[0] ?? { name: "SamadhanSetu Admin", email: "admin@samadhansetu.local" };

  const rawHeaders: Record<string, string> = {};
  parsed.headers.forEach((val, key) => {
    rawHeaders[key] = typeof val === "string" ? val : JSON.stringify(val);
  });

  const msgId =
    parsed.messageId ||
    `<mime-${crypto.createHash("sha1").update(rawBuffer.subarray(0, 512)).digest("hex").slice(0, 16)}@samadhansetu>`;

  const refs = Array.isArray(parsed.references)
    ? parsed.references.join(" ")
    : parsed.references || null;

  const rawHtml = typeof parsed.html === "string" ? parsed.html : null;
  const htmlBodySanitized = rawHtml ? sanitizeEmailHtml(rawHtml) : null;

  let textBody = (parsed.text || "").trim();
  if (!textBody && htmlBodySanitized) {
    textBody = sanitizeHtml(htmlBodySanitized, { allowedTags: [], allowedAttributes: {} })
      .replace(/\s+\n/g, "\n")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  const attachments = (parsed.attachments ?? []).map((att, idx) => ({
    filename: att.filename || `attachment-${idx + 1}`,
    contentType: att.contentType || "application/octet-stream",
    sizeBytes: att.size || att.content.length,
    contentId: att.cid ? att.cid.replace(/^<|>$/g, "") : null,
    isInline: att.contentDisposition === "inline" && Boolean(att.cid),
    content: att.content,
  }));

  return {
    messageId: msgId,
    inReplyTo: parsed.inReplyTo || null,
    references: refs,
    fromName: from.name,
    fromEmail: from.email,
    toName: to.name,
    toEmail: to.email,
    ccEmails: ccList.map((c) => `${c.name} <${c.email}>`).join(", "),
    bccEmails: bccList.map((b) => `${b.name} <${b.email}>`).join(", "),
    subject: parsed.subject || "(No Subject)",
    dateIso: parsed.date && !Number.isNaN(parsed.date.getTime()) ? parsed.date.toISOString() : new Date().toISOString(),
    textBody,
    htmlBodySanitized,
    rawHeaders,
    attachments,
  };
}

/**
 * Low-level binary-safe IMAP TLS client that properly reads IMAP {N} literals.
 */
class ImapClient {
  private socket!: tls.TLSSocket;
  private buffer: Buffer = Buffer.alloc(0);
  private pendingChunks: Buffer[] = [];
  private tagCounter = 0;
  private waitResolve: (() => void) | null = null;
  private closed = false;
  private lastError: Error | null = null;

  private flushChunks() {
    if (this.pendingChunks.length === 0) return;
    if (this.buffer.length === 0 && this.pendingChunks.length === 1) {
      this.buffer = this.pendingChunks[0];
    } else {
      this.buffer = Buffer.concat([this.buffer, ...this.pendingChunks]);
    }
    this.pendingChunks = [];
  }

  private wakeWaiter() {
    if (this.waitResolve) {
      const fn = this.waitResolve;
      this.waitResolve = null;
      fn();
    }
  }

  async connect(host: string, port: number): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      let settled = false;
      this.socket = tls.connect({ host, port, servername: host, timeout: 30000 }, () => {});
      this.socket.on("data", (chunk: Buffer) => {
        this.pendingChunks.push(chunk);
        if (!settled) {
          this.flushChunks();
          const idx = this.buffer.indexOf("\r\n");
          if (idx !== -1) {
            settled = true;
            this.buffer = this.buffer.subarray(idx + 2);
            resolve();
            return;
          }
        }
        this.wakeWaiter();
      });
      this.socket.on("error", (err) => {
        this.closed = true;
        this.lastError = err;
        if (!settled) {
          settled = true;
          reject(err);
        }
        this.wakeWaiter();
      });
      this.socket.on("timeout", () => {
        this.closed = true;
        this.lastError = new Error("IMAP connection timed out.");
        if (!settled) {
          settled = true;
          reject(this.lastError);
        }
        this.wakeWaiter();
      });
      this.socket.on("close", () => {
        this.closed = true;
        this.wakeWaiter();
      });
    });
  }

  private async waitForMoreData(): Promise<void> {
    if (this.pendingChunks.length > 0) {
      this.flushChunks();
      return;
    }
    if (this.closed) {
      throw this.lastError || new Error("IMAP connection closed unexpectedly.");
    }
    await new Promise<void>((resolve) => {
      this.waitResolve = resolve;
    });
    this.flushChunks();
  }

  private async command(cmd: string): Promise<{ status: string; raw: Buffer }> {
    const tag = `T${++this.tagCounter}`;
    this.socket.write(`${tag} ${cmd}\r\n`);
    this.flushChunks();

    let pos = 0;
    while (true) {
      let foundTagEnd = -1;
      while (pos < this.buffer.length) {
        const lineEnd = this.buffer.indexOf("\r\n", pos);
        if (lineEnd === -1) break;
        const line = this.buffer.subarray(pos, lineEnd).toString("latin1");
        if (line.startsWith(`${tag} `)) {
          foundTagEnd = lineEnd + 2;
          break;
        }
        const litMatch = line.match(/\{(\d+)\}$/);
        if (litMatch) {
          const litLen = Number(litMatch[1]);
          const litStart = lineEnd + 2;
          if (litStart + litLen > this.buffer.length) {
            break; // Wait for remaining literal bytes; resume from same `pos`
          }
          pos = litStart + litLen;
        } else {
          pos = lineEnd + 2;
        }
      }

      if (foundTagEnd !== -1) {
        const responseBuf = this.buffer.subarray(0, foundTagEnd);
        this.buffer = this.buffer.subarray(foundTagEnd);
        const lastCrLf = responseBuf.lastIndexOf("\r\n", foundTagEnd - 3);
        const statusLine = responseBuf
          .subarray(lastCrLf >= 0 ? lastCrLf + 2 : 0, foundTagEnd - 2)
          .toString("utf8");
        const status = statusLine.startsWith(`${tag} OK`)
          ? "OK"
          : statusLine.startsWith(`${tag} NO`)
            ? "NO"
            : "BAD";
        return { status, raw: responseBuf };
      }

      await this.waitForMoreData();
    }
  }

  async login(user: string, pass: string): Promise<void> {
    const res = await this.command(`LOGIN "${user.replace(/"/g, '\\"')}" "${pass.replace(/"/g, '\\"')}"`);
    if (res.status !== "OK") {
      throw new Error("IMAP authentication failed. Verify email address and App Password.");
    }
  }

  async listMailboxes(): Promise<Array<{ mailbox: string; flags: string[] }>> {
    const res = await this.command('LIST "" "*"');
    if (res.status !== "OK") return [{ mailbox: "INBOX", flags: [] }];
    const text = res.raw.toString("utf8");
    const out: Array<{ mailbox: string; flags: string[] }> = [];
    for (const line of text.split("\r\n")) {
      const m = line.match(/^\* LIST \(([^)]*)\) (?:"[^"]*"|NIL) (?:"([^"]+)"|(\S+))/i);
      if (m) {
        const flags = m[1].split(/\s+/).filter(Boolean);
        const mailbox = m[2] || m[3];
        if (mailbox && !flags.some((f) => f.toLowerCase() === "\\noselect")) {
          out.push({ mailbox, flags });
        }
      }
    }
    return out;
  }

  async selectMailbox(mailbox: string): Promise<{ exists: number; uidValidity: number | null }> {
    const res = await this.command(`SELECT "${mailbox.replace(/"/g, '\\"')}"`);
    if (res.status !== "OK") {
      throw new Error(`Unable to open mailbox "${mailbox}".`);
    }
    const text = res.raw.toString("utf8");
    const existsMatch = text.match(/\*\s+(\d+)\s+EXISTS/i);
    const uidValMatch = text.match(/\[UIDVALIDITY\s+(\d+)\]/i);
    return {
      exists: existsMatch ? Number(existsMatch[1]) : 0,
      uidValidity: uidValMatch ? Number(uidValMatch[1]) : null,
    };
  }

  async searchUids(criteria = "ALL"): Promise<number[]> {
    const res = await this.command(`UID SEARCH ${criteria}`);
    if (res.status !== "OK") return [];
    const text = res.raw.toString("utf8");
    const m = text.match(/\* SEARCH([^\r\n]*)/i);
    if (!m) return [];
    return m[1]
      .trim()
      .split(/\s+/)
      .map((n) => Number(n))
      .filter((n) => Number.isFinite(n) && n > 0);
  }

  async fetchUidsBatch(uids: number[]): Promise<
    Array<{ uid: number; flags: string[]; rawMessage: Buffer }>
  > {
    if (uids.length === 0) return [];
    const res = await this.command(`UID FETCH ${uids.join(",")} (UID FLAGS BODY.PEEK[])`);
    if (res.status !== "OK") return [];

    const out: Array<{ uid: number; flags: string[]; rawMessage: Buffer }> = [];
    const buf = res.raw;
    let pos = 0;

    while (pos < buf.length) {
      const lineEnd = buf.indexOf("\r\n", pos);
      if (lineEnd === -1) break;
      const line = buf.subarray(pos, lineEnd).toString("latin1");
      const litMatch = line.match(/^\*\s+\d+\s+FETCH\s+\((.*)\{(\d+)\}$/i);
      if (litMatch) {
        const metaPart = litMatch[1];
        const litLen = Number(litMatch[2]);
        const litStart = lineEnd + 2;
        const litEnd = Math.min(buf.length, litStart + litLen);
        const rawMessage = buf.subarray(litStart, litEnd);

        const uidMatch = metaPart.match(/UID\s+(\d+)/i);
        const flagsMatch = metaPart.match(/FLAGS\s+\(([^)]*)\)/i);
        const uid = uidMatch ? Number(uidMatch[1]) : 0;
        const flags = flagsMatch ? flagsMatch[1].split(/\s+/).filter(Boolean) : [];
        if (uid > 0 && rawMessage.length > 0) {
          out.push({ uid, flags, rawMessage });
        }
        // Advance past literal and closing ")\r\n"
        const afterLit = buf.indexOf("\r\n", litEnd);
        pos = afterLit !== -1 ? afterLit + 2 : litEnd;
      } else {
        pos = lineEnd + 2;
      }
    }
    return out;
  }

  async storeFlags(uid: number, action: "+FLAGS.SILENT" | "-FLAGS.SILENT", flags: string[]): Promise<void> {
    await this.command(`UID STORE ${uid} ${action} (${flags.join(" ")})`);
  }

  async logout(): Promise<void> {
    try {
      await this.command("LOGOUT");
    } catch {}
    try {
      this.socket.end();
    } catch {}
  }
}

function mapMailboxToFolder(mailbox: string, flags: string[]): EmailFolderKey | null {
  const fLower = flags.map((f) => f.toLowerCase());
  const mLower = mailbox.toLowerCase();
  if (mLower === "inbox" || fLower.includes("\\inbox")) return "INBOX";
  if (fLower.includes("\\sent") || mLower.includes("sent")) return "SENT";
  if (fLower.includes("\\drafts") || mLower.includes("draft")) return "DRAFTS";
  if (fLower.includes("\\flagged") || mLower.includes("starred")) return "STARRED";
  if (fLower.includes("\\important") || mLower.includes("important")) return "IMPORTANT";
  if (fLower.includes("\\junk") || mLower.includes("spam") || mLower.includes("junk")) return "SPAM";
  if (fLower.includes("\\trash") || mLower.includes("trash") || mLower.includes("bin")) return "TRASH";
  if (fLower.includes("\\all") || mLower.includes("archive")) return "ARCHIVED";
  return null;
}

export async function syncIncomingEmails(
  session: SessionContext,
  opts?: { folder?: EmailFolderKey | "ALL"; pageSize?: number; loadOlder?: boolean }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: Admin role required to sync emails.", httpStatus: 403 as const };
  }
  if (globalForSync.__emailSyncActive) {
    return {
      ok: false as const,
      error: "An email synchronization is already in progress. Please wait for it to finish.",
      httpStatus: 409 as const,
    };
  }

  const db = await getDb();
  const cfg = resolveImapConfig();
  const syncId = `SYN-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const nowIso = new Date().toISOString();

  if (!cfg.configured) {
    await db
      .prepare(
        `INSERT INTO email_sync_logs (sync_id, provider, status, fetched_count, updated_count, matched_count, unmatched_count, error_message, triggered_by, created_at)
         VALUES (?, 'IMAP', 'FAILED_NOT_CONFIGURED', 0, 0, 0, 0, ?, ?, ?)`
      )
      .run(syncId, "IMAP/SMTP credentials not configured.", session.actorName, nowIso);
    return {
      ok: false as const,
      error: "Email mailbox credentials (IMAP/SMTP) are not configured.",
      httpStatus: 400 as const,
    };
  }

  globalForSync.__emailSyncActive = true;
  const client = new ImapClient();
  let newCount = 0;
  let updatedCount = 0;
  let matchedCount = 0;
  let unmatchedCount = 0;

  try {
    await client.connect(cfg.host, cfg.port);
    await client.login(cfg.user, cfg.pass);

    const mailboxes = await client.listMailboxes();
    const folderToMailbox = new Map<EmailFolderKey, string>();
    for (const mb of mailboxes) {
      const mapped = mapMailboxToFolder(mb.mailbox, mb.flags);
      if (mapped && !folderToMailbox.has(mapped)) {
        folderToMailbox.set(mapped, mb.mailbox);
      }
    }
    if (!folderToMailbox.has("INBOX")) {
      folderToMailbox.set("INBOX", "INBOX");
    }

    const targetFolders: EmailFolderKey[] =
      opts?.folder && opts.folder !== "ALL"
        ? folderToMailbox.has(opts.folder)
          ? [opts.folder]
          : ["INBOX"]
        : (["INBOX", "SENT"] as EmailFolderKey[]).filter((f) => folderToMailbox.has(f));

    const batchLimit = Math.min(35, Math.max(10, opts?.pageSize ?? 20));

    for (const folderKey of targetFolders) {
      const mailboxName = folderToMailbox.get(folderKey);
      if (!mailboxName) continue;

      const info = await client.selectMailbox(mailboxName);
      const allUids = await client.searchUids("ALL");
      if (allUids.length === 0) {
        await db
          .prepare(
            `INSERT INTO email_sync_checkpoints (folder, imap_mailbox, uid_validity, last_uid, total_remote, last_sync_at, last_status)
             VALUES (?, ?, ?, 0, 0, ?, 'SYNCED')
             ON CONFLICT(folder) DO UPDATE SET imap_mailbox = EXCLUDED.imap_mailbox, total_remote = 0, last_sync_at = EXCLUDED.last_sync_at, last_status = 'SYNCED'`
          )
          .run(folderKey, mailboxName, info.uidValidity, nowIso);
        continue;
      }

      // Real-time delta sync: if we have a valid checkpoint, only fetch NEW UIDs (> last_uid).
      // On initial sync (no checkpoint or uidValidity changed), fetch only the latest `batchLimit` UIDs.
      const checkpoint = await db
        .prepare("SELECT last_uid, uid_validity FROM email_sync_checkpoints WHERE folder = ? LIMIT 1")
        .get<{ last_uid: number | null; uid_validity: number | null }>(folderKey);

      const checkpointValid =
        checkpoint &&
        (checkpoint.last_uid ?? 0) > 0 &&
        (info.uidValidity === null || checkpoint.uid_validity === info.uidValidity);

      let uidsToFetch: number[];
      if (checkpointValid) {
        const lastUid = Number(checkpoint.last_uid);
        uidsToFetch = allUids.filter((u) => u > lastUid).slice(-batchLimit);
      } else {
        const existingUidsRows = await db
          .prepare("SELECT imap_uid FROM email_messages WHERE folder = ? AND imap_uid IS NOT NULL")
          .all<{ imap_uid: number }>(folderKey);
        const existingUidSet = new Set(existingUidsRows.map((r) => r.imap_uid));
        uidsToFetch = allUids.filter((u) => !existingUidSet.has(u)).slice(-batchLimit);
      }

      // Fetch in chunks of 5 to keep memory & IMAP responses fast
      for (let i = 0; i < uidsToFetch.length; i += 5) {
        const chunk = uidsToFetch.slice(i, i + 5);
        const fetched = await client.fetchUidsBatch(chunk);

        for (const msg of fetched) {
          const isSeen = msg.flags.some((f) => f.toLowerCase() === "\\seen") ? 1 : 0;
          const isFlagged = msg.flags.some((f) => f.toLowerCase() === "\\flagged") ? 1 : 0;
          const parsed = await parseMimeMessage(msg.rawMessage);

          const existing = await db
            .prepare("SELECT email_id, thread_id FROM email_messages WHERE message_id_header = ? LIMIT 1")
            .get<{ email_id: string; thread_id: string }>(parsed.messageId);

          if (existing) {
            await db
              .prepare(
                `UPDATE email_messages
                 SET is_read = ?, is_starred = ?, folder = ?, imap_uid = COALESCE(imap_uid, ?),
                     body_text = ?, html_body_sanitized = ?, cc_emails = ?, raw_headers_json = ?, sync_status = 'SYNCED'
                 WHERE email_id = ?`
              )
              .run(
                isSeen,
                isFlagged,
                folderKey,
                msg.uid,
                parsed.textBody,
                parsed.htmlBodySanitized,
                parsed.ccEmails,
                JSON.stringify(parsed.rawHeaders),
                existing.email_id
              );
            updatedCount++;
            continue;
          }

          // Match thread via In-Reply-To, References, or [DSP-...]/[COM-...] subject tag
          let matchedThread: { thread_id: string; comm_id: string | null; dispatch_id: string | null } | undefined;
          const refIds = [parsed.inReplyTo, ...(parsed.references ? parsed.references.split(/\s+/) : [])].filter(
            (v): v is string => Boolean(v)
          );
          for (const ref of refIds) {
            const found = await db
              .prepare("SELECT thread_id, comm_id, dispatch_id FROM email_messages WHERE message_id_header = ? LIMIT 1")
              .get<{ thread_id: string; comm_id: string | null; dispatch_id: string | null }>(ref);
            if (found) {
              matchedThread = found;
              break;
            }
          }

          if (!matchedThread) {
            const tagMatch = parsed.subject.match(/\[(DSP-[A-Z0-9-]+|COM-[A-Z0-9-]+)\]/i);
            if (tagMatch) {
              const tag = tagMatch[1].toUpperCase();
              const found = await db
                .prepare("SELECT thread_id, comm_id, dispatch_id FROM email_messages WHERE thread_id = ? OR dispatch_id = ? OR comm_id = ? LIMIT 1")
                .get<{ thread_id: string; comm_id: string | null; dispatch_id: string | null }>(tag, tag, tag);
              matchedThread = found ?? {
                thread_id: tag,
                comm_id: tag.startsWith("COM-") ? tag : null,
                dispatch_id: tag.startsWith("DSP-") ? tag : null,
              };
            }
          }

          const direction =
            folderKey === "SENT" || parsed.fromEmail === cfg.user.toLowerCase() ? "OUTBOUND" : "INBOUND";
          const isMatched = Boolean(matchedThread);
          const threadId =
            matchedThread?.thread_id ?? `THR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
          const emailId = `EML-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

          // Save attachments & rewrite inline cid: URLs
          let finalHtml = parsed.htmlBodySanitized;
          const attMeta: Array<{ attachment_id: string; filename: string; content_type: string; size_bytes: number; is_inline: boolean }> = [];

          const pendingAttInserts: Array<{
            attId: string;
            filename: string;
            contentType: string;
            sizeBytes: number;
            contentId: string | null;
            isInline: boolean;
            storagePath: string;
          }> = [];

          for (const att of parsed.attachments) {
            const attId = `ATT-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
            const safeName = att.filename.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80);
            const storageKey = `emails/${attId}-${safeName}`;
            await uploadStorageObject(
              EMAIL_ATTACHMENTS_BUCKET,
              storageKey,
              att.content,
              att.contentType
            );
            pendingAttInserts.push({
              attId,
              filename: att.filename,
              contentType: att.contentType,
              sizeBytes: att.sizeBytes,
              contentId: att.contentId,
              isInline: att.isInline,
              storagePath: storageKey,
            });
            attMeta.push({
              attachment_id: attId,
              filename: att.filename,
              content_type: att.contentType,
              size_bytes: att.sizeBytes,
              is_inline: att.isInline,
            });
            if (finalHtml && att.contentId) {
              const cidPattern = new RegExp(`cid:${att.contentId.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`, "gi");
              finalHtml = finalHtml.replace(cidPattern, `/api/admin/communications/attachments/${attId}`);
            }
          }

          await db
            .prepare(
              `INSERT INTO email_messages (
                email_id, thread_id, comm_id, dispatch_id, message_id_header,
                in_reply_to, references_header, direction,
                sender_email, sender_name, recipient_email, recipient_name,
                cc_emails, bcc_emails, subject, body_text, html_body_sanitized,
                raw_headers_json, attachments_json, is_read, is_starred,
                folder, imap_uid, matched_status, sync_status, received_at, sent_at, created_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'SYNCED', ?, ?, ?)`
            )
            .run(
              emailId,
              threadId,
              matchedThread?.comm_id ?? null,
              matchedThread?.dispatch_id ?? null,
              parsed.messageId,
              parsed.inReplyTo,
              parsed.references,
              direction,
              parsed.fromEmail,
              parsed.fromName,
              parsed.toEmail,
              parsed.toName,
              parsed.ccEmails,
              parsed.bccEmails,
              parsed.subject,
              parsed.textBody,
              finalHtml,
              JSON.stringify(parsed.rawHeaders),
              JSON.stringify(attMeta),
              direction === "OUTBOUND" ? 1 : isSeen,
              isFlagged,
              folderKey,
              msg.uid,
              isMatched ? "MATCHED" : "UNMATCHED",
              parsed.dateIso,
              direction === "OUTBOUND" ? parsed.dateIso : null,
              nowIso
            );

          for (const pa of pendingAttInserts) {
            await db
              .prepare(
                `INSERT INTO email_attachments (
                  attachment_id, email_id, filename, content_type, size_bytes, content_id, is_inline, storage_path, created_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .run(
                pa.attId,
                emailId,
                pa.filename,
                pa.contentType,
                pa.sizeBytes,
                pa.contentId,
                pa.isInline ? 1 : 0,
                pa.storagePath,
                nowIso
              );
          }

          if (isMatched && direction === "INBOUND") {
            matchedCount++;
            const senderUser = await db
              .prepare("SELECT user_id, role, full_name FROM users WHERE LOWER(email_demo) = ? LIMIT 1")
              .get<{ user_id: string; role: string; full_name: string }>(parsed.fromEmail);

            await db
              .prepare(
                `INSERT INTO official_communications (
                  comm_id, comm_type, subject, body, sender_user_id, sender_role, sender_name,
                  recipient_user_id, recipient_role, department_id, is_read, is_archived, parent_comm_id, created_at
                ) VALUES (?, 'DIRECT', ?, ?, ?, ?, ?, 'USR-ADMIN-01', 'ADMIN', NULL, ?, 0, ?, ?)`
              )
              .run(
                `COM-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
                parsed.subject,
                parsed.textBody,
                senderUser?.user_id ?? parsed.fromEmail,
                senderUser?.role ?? "CATEGORY_OFFICER",
                senderUser?.full_name ?? parsed.fromName,
                isSeen,
                matchedThread?.comm_id ?? threadId,
                parsed.dateIso
              );
          } else if (direction === "INBOUND") {
            unmatchedCount++;
          }
          newCount++;
        }
      }

      const maxUid = allUids[allUids.length - 1] ?? 0;
      await db
        .prepare(
          `INSERT INTO email_sync_checkpoints (folder, imap_mailbox, uid_validity, last_uid, total_remote, last_sync_at, last_status)
           VALUES (?, ?, ?, ?, ?, ?, 'SYNCED')
           ON CONFLICT(folder) DO UPDATE SET
             imap_mailbox = EXCLUDED.imap_mailbox,
             uid_validity = EXCLUDED.uid_validity,
             last_uid = GREATEST(email_sync_checkpoints.last_uid, EXCLUDED.last_uid),
             total_remote = EXCLUDED.total_remote,
             last_sync_at = EXCLUDED.last_sync_at,
             last_status = 'SYNCED'`
        )
        .run(folderKey, mailboxName, info.uidValidity, maxUid, allUids.length, nowIso);
    }

    await db
      .prepare(
        `INSERT INTO email_sync_logs (sync_id, provider, status, fetched_count, updated_count, matched_count, unmatched_count, error_message, triggered_by, created_at)
         VALUES (?, 'IMAP', 'SUCCESS', ?, ?, ?, ?, NULL, ?, ?)`
      )
      .run(syncId, newCount, updatedCount, matchedCount, unmatchedCount, session.actorName, nowIso);

    return {
      ok: true as const,
      syncId,
      fetchedCount: newCount,
      updatedCount,
      matchedCount,
      unmatchedCount,
      syncedAt: nowIso,
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    await db
      .prepare(
        `INSERT INTO email_sync_logs (sync_id, provider, status, fetched_count, updated_count, matched_count, unmatched_count, error_message, triggered_by, created_at)
         VALUES (?, 'IMAP', 'ERROR', ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(syncId, newCount, updatedCount, matchedCount, unmatchedCount, errMsg, session.actorName, nowIso);
    return { ok: false as const, error: errMsg, httpStatus: 500 as const };
  } finally {
    globalForSync.__emailSyncActive = false;
    await client.logout();
  }
}

export async function listEmailThreads(
  session: SessionContext,
  opts?: { folder?: EmailFolderKey | "ALL"; q?: string; page?: number; pageSize?: number }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();

  const checkpoints = await db
    .prepare("SELECT folder, imap_mailbox, total_remote, last_sync_at, last_status FROM email_sync_checkpoints")
    .all<{
      folder: string;
      imap_mailbox: string;
      total_remote: number;
      last_sync_at: string | null;
      last_status: string | null;
    }>();

  const folderCountsRows = await db
    .prepare(
      `SELECT folder, COUNT(*) as total, SUM(CASE WHEN is_read = 0 AND direction = 'INBOUND' THEN 1 ELSE 0 END) as unread
       FROM email_messages
       GROUP BY folder`
    )
    .all<{ folder: string; total: number; unread: number }>();

  const folderCounts: Record<string, { total: number; unread: number }> = {};
  for (const r of folderCountsRows) {
    folderCounts[r.folder] = { total: Number(r.total), unread: Number(r.unread) };
  }

  const conds: string[] = [];
  const params: (string | number)[] = [];
  if (opts?.folder && opts.folder !== "ALL") {
    if (opts.folder === "STARRED") {
      conds.push("is_starred = 1");
    } else {
      conds.push("folder = ?");
      params.push(opts.folder);
    }
  }
  if (opts?.q?.trim()) {
    const term = `%${opts.q.trim()}%`;
    conds.push("(subject LIKE ? OR body_text LIKE ? OR sender_email LIKE ? OR sender_name LIKE ? OR recipient_email LIKE ?)");
    params.push(term, term, term, term, term);
  }

  const where = conds.length > 0 ? `WHERE ${conds.join(" AND ")}` : "";
  const messages = await db
    .prepare(`SELECT * FROM email_messages ${where} ORDER BY received_at ASC`)
    .all<Record<string, unknown>>(...params);

  const threadMap = new Map<
    string,
    {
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
      messages: Array<Record<string, unknown>>;
    }
  >();

  for (const m of messages) {
    const tid = String(m.thread_id);
    const existing = threadMap.get(tid);
    const isUnread = String(m.direction) === "INBOUND" && !m.is_read ? 1 : 0;
    const isStarred = Boolean(m.is_starred);
    const bodyPreview = String(m.body_text ?? "").replace(/\s+/g, " ").trim().slice(0, 140);

    if (!existing) {
      threadMap.set(tid, {
        threadId: tid,
        subject: String(m.subject),
        folder: String(m.folder || "INBOX"),
        matchedStatus: String(m.matched_status),
        unreadCount: isUnread,
        isStarred,
        lastActivity: String(m.received_at),
        latestPreview: bodyPreview,
        latestSender: String(m.sender_name || m.sender_email),
        participants: [String(m.sender_email), String(m.recipient_email)],
        messages: [m],
      });
    } else {
      existing.messages.push(m);
      existing.unreadCount += isUnread;
      if (isStarred) existing.isStarred = true;
      existing.lastActivity = String(m.received_at);
      existing.latestPreview = bodyPreview;
      existing.latestSender = String(m.sender_name || m.sender_email);
      if (String(m.matched_status) === "MATCHED") existing.matchedStatus = "MATCHED";
    }
  }

  const allThreads = Array.from(threadMap.values()).sort((a, b) =>
    b.lastActivity.localeCompare(a.lastActivity)
  );
  const page = Math.max(1, opts?.page ?? 1);
  const pageSize = Math.min(50, Math.max(10, opts?.pageSize ?? 25));
  const offset = (page - 1) * pageSize;
  const pagedThreads = allThreads.slice(offset, offset + pageSize);

  const syncLogs = await db
    .prepare("SELECT * FROM email_sync_logs ORDER BY created_at DESC LIMIT 10")
    .all<Record<string, unknown>>();

  return {
    ok: true as const,
    imapConfigured: resolveImapConfig().configured,
    accountEmail: resolveImapConfig().user || null,
    checkpoints,
    folderCounts,
    totalThreads: allThreads.length,
    page,
    pageSize,
    threads: pagedThreads,
    syncLogs,
  };
}

export async function sendOrReplyEmail(
  session: SessionContext,
  input: {
    mode: "REPLY" | "REPLY_ALL" | "FORWARD" | "COMPOSE";
    threadId?: string;
    toEmail: string;
    toName?: string;
    ccEmails?: string;
    subject: string;
    body: string;
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: Admin role required.", httpStatus: 403 as const };
  }
  if (!input.body.trim() || !input.toEmail.trim()) {
    return { ok: false as const, error: "Recipient email and message body are required.", httpStatus: 400 as const };
  }

  const emailConfigured = Boolean(
    process.env.BREVO_API_KEY?.trim() ||
      process.env.RESEND_API_KEY?.trim() ||
      (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS)
  );
  if (!emailConfigured) {
    return {
      ok: false as const,
      error: "Email provider is not configured (set BREVO_API_KEY, RESEND_API_KEY, or SMTP credentials).",
      httpStatus: 400 as const,
    };
  }

  const db = await getDb();
  const threadId = input.threadId?.trim() || `THR-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const lastMsg = await db
    .prepare("SELECT message_id_header, references_header FROM email_messages WHERE thread_id = ? ORDER BY received_at DESC LIMIT 1")
    .get<{ message_id_header: string | null; references_header: string | null }>(threadId);

  const msgId = `<samadhansetu-${crypto.randomUUID().slice(0, 10)}@samadhansetu.local>`;
  let finalSubject = input.subject.trim();
  if ((input.mode === "REPLY" || input.mode === "REPLY_ALL") && !/^re:/i.test(finalSubject)) {
    finalSubject = `Re: ${finalSubject}`;
  } else if (input.mode === "FORWARD" && !/^fwd:/i.test(finalSubject)) {
    finalSubject = `Fwd: ${finalSubject}`;
  }

  const htmlVersion = `<div style="font-family:Inter,Arial,sans-serif;font-size:14px;line-height:1.6;color:#17212B;">${input.body
    .trim()
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\n/g, "<br/>")}</div>`;

  const refs = [lastMsg?.references_header, lastMsg?.message_id_header].filter(Boolean).join(" ") || undefined;
  const headers: Record<string, string> = { "Message-ID": msgId };
  if (input.mode !== "FORWARD" && lastMsg?.message_id_header) {
    headers["In-Reply-To"] = lastMsg.message_id_header;
  }
  if (input.mode !== "FORWARD" && refs) {
    headers["References"] = refs;
  }

  const recipients = [
    input.toEmail.trim(),
    ...(input.ccEmails
      ? input.ccEmails
          .split(",")
          .map((e) => e.trim())
          .filter(Boolean)
      : []),
  ];

  const sendRes = await sendEmailSmart({
    to: recipients.length === 1 ? recipients[0] : recipients,
    subject: finalSubject,
    text: input.body.trim(),
    html: htmlVersion,
    headers,
  });
  if (!sendRes.ok) {
    return { ok: false as const, error: sendRes.error || "Email delivery failed.", httpStatus: 502 as const };
  }
  const info = { messageId: sendRes.messageId || msgId };

  const nowIso = new Date().toISOString();
  await db
    .prepare(
      `INSERT INTO email_messages (
        email_id, thread_id, comm_id, dispatch_id, message_id_header,
        in_reply_to, references_header, direction,
        sender_email, sender_name, recipient_email, recipient_name,
        cc_emails, bcc_emails, subject, body_text, html_body_sanitized,
        raw_headers_json, attachments_json, is_read, is_starred,
        folder, matched_status, sync_status, received_at, sent_at, created_at
      ) VALUES (?, ?, NULL, ?, ?, ?, ?, 'OUTBOUND', ?, ?, ?, ?, ?, '', ?, ?, ?, '{}', '[]', 1, 0, 'SENT', 'MATCHED', 'SYNCED', ?, ?, ?)`
    )
    .run(
      `EML-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      threadId,
      threadId,
      info.messageId || msgId,
      lastMsg?.message_id_header ?? null,
      refs ?? null,
      String(process.env.BREVO_SENDER_EMAIL || process.env.SMTP_USER || "admin@samadhansetu.local"),
      session.actorName,
      input.toEmail.trim(),
      input.toName || input.toEmail.trim(),
      input.ccEmails?.trim() || "",
      finalSubject,
      input.body.trim(),
      htmlVersion,
      nowIso,
      nowIso,
      nowIso
    );

  await db
    .prepare("UPDATE email_messages SET is_read = 1 WHERE thread_id = ? AND direction = 'INBOUND'")
    .run(threadId);

  await recordSystemAuditEvent({
    module: "EMAIL_COMMUNICATIONS",
    targetId: threadId,
    session,
    action: `EMAIL_${input.mode}`,
    reason: `Sent ${input.mode} to ${input.toEmail} in thread ${threadId}`,
  });

  return { ok: true as const, threadId, messageId: info.messageId || msgId };
}

export async function updateEmailFlags(
  session: SessionContext,
  input: { threadId?: string; emailId?: string; is_read?: boolean; is_starred?: boolean; folder?: EmailFolderKey }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const sets: string[] = [];
  const params: (string | number)[] = [];

  if (input.is_read !== undefined) {
    sets.push("is_read = ?");
    params.push(input.is_read ? 1 : 0);
  }
  if (input.is_starred !== undefined) {
    sets.push("is_starred = ?");
    params.push(input.is_starred ? 1 : 0);
  }
  if (input.folder !== undefined) {
    sets.push("folder = ?");
    params.push(input.folder);
  }
  if (sets.length === 0) return { ok: true as const };

  if (input.emailId) {
    await db.prepare(`UPDATE email_messages SET ${sets.join(", ")} WHERE email_id = ?`).run(...params, input.emailId);
  } else if (input.threadId) {
    await db.prepare(`UPDATE email_messages SET ${sets.join(", ")} WHERE thread_id = ?`).run(...params, input.threadId);
  }
  return { ok: true as const };
}
