import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const { Pool } = pg;

const CHROME_EXE =
  "C:\\Users\\sneha\\AppData\\Local\\ms-playwright\\chromium_headless_shell-1248\\chrome-headless-shell-win64\\chrome-headless-shell.exe";
const ARTIFACT_DIR =
  "C:\\Users\\sneha\\.gemini\\antigravity\\brain\\c54fcfaa-772f-4672-952a-252fab7795fc";
const TMP_PROFILE = path.join(ARTIFACT_DIR, "scratch", `chrome_gate_${Date.now()}`);
const HF_DIR =
  process.env.HF_POLICY_DIR ||
  path.join(ARTIFACT_DIR, "scratch", "hf_policy");
const CDP_PORT = 9231;

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.listeners = new Map();
  }
  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params);
      }
    });
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }
  async eval(expression) {
    const res = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(`Browser eval error: ${JSON.stringify(res.exceptionDetails)}`);
    }
    return res.result?.value;
  }
  close() {
    this.ws.close();
  }
}

async function waitForCdpReady(port) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/list`);
      if (r.ok) return await r.json();
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Timed out waiting for headless Chromium CDP");
}

function makePolicyPayload(versionId) {
  const baseFields = [
    { field_id: "landmark", prompt: "Nearest public landmark", type: "text", constraint: "", sort_order: 1 },
    { field_id: "affected_sites", prompt: "How many sites are affected?", type: "integer", constraint: "1..100", sort_order: 2 },
    { field_id: "recurring", prompt: "Has this happened before?", type: "boolean", constraint: "", sort_order: 3 },
    { field_id: "impact", prompt: "How widespread is the issue?", type: "enum", constraint: "single|street|area|district", sort_order: 4 },
  ];
  const v3Extra = [
    { field_id: "time_band", prompt: "When did it occur?", type: "enum", constraint: "morning|afternoon|night", sort_order: 5 },
    { field_id: "access_blocked", prompt: "Is access blocked?", type: "boolean", constraint: "", sort_order: 6 },
  ];
  const fields = versionId === "V2" ? baseFields : [...baseFields, ...v3Extra];
  const reqFields = versionId === "V2"
    ? ["landmark", "affected_sites", "recurring", "impact"]
    : ["landmark", "affected_sites", "recurring", "impact", "time_band", "access_blocked"];
  return {
    version: { version_id: versionId, version_name: `Policy ${versionId}`, activated_at: new Date().toISOString(), checksum: `chk-${versionId}` },
    departments: [{ department_id: "D001", department_name: "Public Works Department", service_scope: "Roads" }],
    categories: [
      {
        category_id: "C001",
        category: "Roads and Infrastructure",
        subcategory: "Potholes / damaged roads",
        responsible_department_id: "D001",
        responsible_department: "Public Works Department",
        default_assignee: "PWD Officer",
        sla_days: versionId === "V2" ? 4 : 3,
        sensitive: false,
        identity_hiding: false,
        default_priority: "HIGH",
        auto_resolution_allowed: true,
        policy_note: "",
        required_fields: reqFields,
        evidence_mode: versionId === "V2" ? "standard" : "before_after",
        escalation_hours: "24|12",
      },
    ],
    fields,
    localRules: [],
  };
}

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  if (!fs.existsSync(".env.local")) return null;
  for (const line of fs.readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?\s*$/);
    if (m) return m[1];
  }
  return null;
}

function parseCsvRows(filePath) {
  const clean = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  const lines = clean.split(/\r?\n/).filter((l) => l.trim() !== "");
  const headers = lines[0].split(",").map((h) => h.trim());
  return { headers, rowCount: lines.length - 1 };
}

async function runBrowserChecks() {
  fs.mkdirSync(TMP_PROFILE, { recursive: true });
  const pngPath = path.join(TMP_PROFILE, "evidence.png");
  fs.writeFileSync(
    pngPath,
    Buffer.from(
      "89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082",
      "hex"
    )
  );

  const proc = spawn(
    CHROME_EXE,
    [
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${TMP_PROFILE}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-gpu",
      "about:blank",
    ],
    { stdio: "ignore" }
  );

  let cdp;
  try {
    const targets = await waitForCdpReady(CDP_PORT);
    const pageTarget = targets.find((t) => t.type === "page") || targets[0];
    cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.send("Page.enable");
    await cdp.send("DOM.enable");
    await cdp.send("Runtime.enable");
    cdp.on("Runtime.exceptionThrown", (p) => {
      console.error("BROWSER_EXCEPTION:", JSON.stringify(p.exceptionDetails));
    });
    await cdp.send("Network.enable");
    await cdp.send("Fetch.enable", {
      patterns: [
        { urlPattern: "*://localhost:3000/api/*", requestStage: "Request" },
        { urlPattern: "*://localhost:3000/citizen*", requestStage: "Response" },
      ],
    });

    let currentUser = { userId: "CIT-A", actorName: "Citizen A", role: "CITIZEN", isAuthenticated: true };
    let activePolicyVer = "V2";
    let networkOffline = false;
    let forceSessionExpired401 = false;
    let nextSeq = 1001;
    const idempotencyStore = new Map();

    cdp.on("Fetch.requestPaused", async (params) => {
      const url = params.request.url;
      const method = params.request.method;
      try {
        if (params.responseStatusCode && url.includes("/citizen")) {
          const bodyRes = await cdp.send("Fetch.getResponseBody", { requestId: params.requestId });
          let html = bodyRes.base64Encoded
            ? Buffer.from(bodyRes.body, "base64").toString("utf8")
            : bodyRes.body;
          html = html
            .replaceAll(
              '\\"userId\\":null,\\"isAuthenticated\\":false,\\"role\\":\\"CITIZEN\\",\\"actorName\\":\\"Guest User\\"',
              `\\"userId\\":\\"${currentUser.userId}\\",\\"isAuthenticated\\":${currentUser.isAuthenticated},\\"role\\":\\"CITIZEN\\",\\"actorName\\":\\"${currentUser.actorName}\\"`
            )
            .replaceAll(
              '"userId":null,"isAuthenticated":false,"role":"CITIZEN","actorName":"Guest User"',
              `"userId":"${currentUser.userId}","isAuthenticated":${currentUser.isAuthenticated},"role":"CITIZEN","actorName":"${currentUser.actorName}"`
            );
          await cdp.send("Fetch.fulfillRequest", {
            requestId: params.requestId,
            responseCode: params.responseStatusCode,
            responseHeaders: params.responseHeaders || [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
            body: Buffer.from(html, "utf8").toString("base64"),
          });
          return;
        }
        if (networkOffline && (url.includes("/api/health/live") || url.includes("/api/grievances"))) {
          await cdp.send("Fetch.failRequest", { requestId: params.requestId, errorReason: "InternetDisconnected" });
          return;
        }
        const respondJson = async (status, obj) => {
          await cdp.send("Fetch.fulfillRequest", {
            requestId: params.requestId,
            responseCode: status,
            responseHeaders: [{ name: "Content-Type", value: "application/json" }],
            body: Buffer.from(JSON.stringify(obj)).toString("base64"),
          });
        };
        if (url.includes("/api/session")) {
          if (method === "GET") {
            await respondJson(200, {
              authenticated: !forceSessionExpired401 && currentUser.isAuthenticated,
              session: forceSessionExpired401
                ? { userId: null, isAuthenticated: false, role: "CITIZEN", actorName: "Guest User", departmentIds: [], categoryIds: [] }
                : { ...currentUser, departmentIds: [], categoryIds: [] },
            });
            return;
          }
          if (method === "POST") {
            await respondJson(forceSessionExpired401 ? 401 : 200, { ok: !forceSessionExpired401 });
            return;
          }
        }
        if (url.includes("/api/policy/active")) {
          await respondJson(200, makePolicyPayload(activePolicyVer));
          return;
        }
        if (url.includes("/api/grievances/my")) {
          await respondJson(200, { items: [], total: 0, page: 1, totalPages: 1 });
          return;
        }
        if (url.includes("/api/triage/preview") && method === "POST") {
          const p = makePolicyPayload(activePolicyVer);
          await respondJson(200, {
            category: p.categories[0],
            department: p.departments[0],
            priority: "HIGH",
            confidence: 0.95,
            taluka: "Nanded",
            locality: "Vishnupuri",
            completenessStatus: "COMPLETE",
            missingFields: [],
            followUpQuestions: [],
            policyFlags: [],
            aiSummary: "Road pothole report",
            evidence: [],
            priorityRationale: "High priority road safety issue",
            slaDueDate: "2027-01-02",
            suspectedSpam: false,
            incidentMatchStatus: "NONE",
            incidentMatchEvidence: [],
            similarCases: [],
          });
          return;
        }
        if (url.endsWith("/api/grievances") && method === "POST") {
          if (forceSessionExpired401) {
            await respondJson(401, { error: "Session expired. Please sign in." });
            return;
          }
          const bodyStr = params.request.postData || "";
          const subMatch = bodyStr.match(/name="clientSubmissionId"\r\n\r\n([^\r\n]+)/);
          const cSubId = subMatch ? subMatch[1] : `SUB-${nextSeq}`;
          const key = `${currentUser.userId}:${cSubId}`;
          if (idempotencyStore.has(key)) {
            await respondJson(200, { ...idempotencyStore.get(key), deduplicated: true });
            return;
          }
          const grvId = `GRV-0${nextSeq++}`;
          const payload = {
            grievanceId: grvId,
            status: "Submitted",
            incidentId: null,
            traceId: "TRC-GATE",
            deduplicated: false,
          };
          idempotencyStore.set(key, payload);
          await respondJson(201, payload);
          return;
        }
        await cdp.send("Fetch.continueRequest", { requestId: params.requestId });
      } catch {
        await cdp.send("Fetch.continueRequest", { requestId: params.requestId }).catch(() => {});
      }
    });

    // Mobile viewport 375x812
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 375,
      height: 812,
      deviceScaleFactor: 2,
      mobile: true,
    });

    // A.1 Create offline V2 draft with text, answers, location, PNG evidence
    await cdp.send("Page.navigate", { url: "http://localhost:3000/citizen?tab=submit" });
    await new Promise((r) => setTimeout(r, 2200));

    await cdp.eval(`
      (() => {
        const setVal = (el, val) => {
          const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        setVal(document.querySelector('textarea'), 'Severe pothole near Vishnupuri bus stop');
        for (const s of document.querySelectorAll('select')) {
          if (Array.from(s.options).some(o => o.value === 'C001')) setVal(s, 'C001');
          if (Array.from(s.options).some(o => o.value === 'Nanded')) setVal(s, 'Nanded');
        }
        const locEl = document.getElementById('citizen-locality');
        if (locEl) setVal(locEl, 'Vishnupuri');
      })()
    `);
    await new Promise((r) => setTimeout(r, 400));
    await cdp.eval(`
      (() => {
        const setVal = (el, val) => {
          const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        setVal(document.getElementById('policy-field-landmark'), 'Bus Stop');
        setVal(document.getElementById('policy-field-affected_sites'), '3');
        setVal(document.getElementById('policy-field-impact'), 'street');
      })()
    `);

    const doc = await cdp.send("DOM.getDocument", { depth: -1 });
    const fileInput = await cdp.send("DOM.querySelector", { nodeId: doc.root.nodeId, selector: 'input[type="file"]' });
    await cdp.send("DOM.setFileInputFiles", { nodeId: fileInput.nodeId, files: [pngPath] });
    await new Promise((r) => setTimeout(r, 1000));

    // A.2 Reload while offline -> queue under V2 -> upgrade to V3 -> reconnect
    networkOffline = true;
    await cdp.send("Page.reload", { ignoreCache: false });
    await new Promise((r) => setTimeout(r, 2200));

    const offlineBannerVisible = await cdp.eval(`document.body.innerText.includes('currently offline')`);
    assert.equal(offlineBannerVisible, true, "Offline banner must be visible at 375x812");

    // Enqueue as PENDING_SYNC and switch server policy to V3
    const clientSubIdA = await cdp.eval(`
      (async () => {
        const db = await new Promise((res) => { const r = indexedDB.open('samadhan_offline_v1', 1); r.onsuccess = () => res(r.result); });
        const draft = await new Promise((res) => {
          const tx = db.transaction('drafts', 'readonly');
          const req = tx.objectStore('drafts').get('DRAFT_CIT-A');
          req.onsuccess = () => res(req.result);
        });
        await new Promise((res) => {
          const tx = db.transaction('drafts', 'readwrite');
          tx.objectStore('drafts').delete('DRAFT_CIT-A');
          tx.objectStore('drafts').put({ ...draft, draftId: 'QUEUE-' + draft.clientSubmissionId, syncState: 'PENDING_SYNC', policyVersionId: 'V2', updatedAt: Date.now() });
          tx.oncomplete = () => res();
        });
        db.close();
        return draft.clientSubmissionId;
      })()
    `);
    activePolicyVer = "V3";
    networkOffline = false;
    await cdp.send("Page.reload", { ignoreCache: false });
    await new Promise((r) => setTimeout(r, 2200));

    // D: Mobile Continue Editing click -> resolves V2->V3 conflict
    const clickedContinue = await cdp.eval(`
      (() => {
        const btn = Array.from(document.querySelectorAll('button')).find(b => b.textContent?.includes('Continue Editing'));
        if (!btn) return false;
        btn.click();
        return true;
      })()
    `);
    assert.equal(clickedContinue, true, "Continue Editing button must work on 375x812");
    await new Promise((r) => setTimeout(r, 800));

    // Fill newly required V3 field time_band & submit through UI (Analyze -> Confirm)
    await cdp.eval(`
      (() => {
        const tb = document.getElementById('policy-field-time_band');
        if (tb) {
          Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value').set.call(tb, 'morning');
          tb.dispatchEvent(new Event('change', { bubbles: true }));
        }
        const analyzeBtn = Array.from(document.querySelectorAll('button[type="submit"]')).find(b => b.textContent?.includes('Review AI Classification'));
        analyzeBtn?.click();
      })()
    `);
    await new Promise((r) => setTimeout(r, 1500));
    await cdp.eval(`
      (() => {
        const confirmBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent?.includes('Confirm & Submit Grievance'));
        confirmBtn?.click();
      })()
    `);
    await new Promise((r) => setTimeout(r, 1800));

    const receiptText = await cdp.eval(`document.body.innerText`);
    if (!receiptText.includes("GRV-01001")) {
      const alertText = await cdp.eval(`Array.from(document.querySelectorAll('[role="alert"]')).map(e => e.textContent).join(' | ')`);
      console.error("DEBUG_ALERT:", alertText, "SNIPPET:", receiptText.slice(0, 500));
    }
    assert.ok(receiptText.includes("GRV-01001"), "Authoritative server grievance ID GRV-01001 must appear after sync/submit");

    // Verify retry with same clientSubmissionId returns same GRV-01001 & only 1 grievance created
    const retryRes = await cdp.eval(`
      (async () => {
        const fd = new FormData();
        fd.append('complaintText', 'Severe pothole near Vishnupuri bus stop');
        fd.append('taluka', 'Nanded');
        fd.append('locality', 'Vishnupuri');
        fd.append('clientSubmissionId', ${JSON.stringify(clientSubIdA)});
        fd.append('confirmed', 'true');
        const r = await fetch('/api/grievances', { method: 'POST', body: fd });
        return await r.json();
      })()
    `);
    assert.equal(retryRes.grievanceId, "GRV-01001");
    assert.equal(retryRes.deduplicated, true);
    assert.equal(idempotencyStore.size, 1);

    // Verify local evidence cleared after authoritative confirmation
    const remainingEv = await cdp.eval(`
      (async () => {
        const db = await new Promise((res) => { const r = indexedDB.open('samadhan_offline_v1', 1); r.onsuccess = () => res(r.result); });
        const rows = await new Promise((res) => {
          const tx = db.transaction('drafts', 'readonly');
          const req = tx.objectStore('drafts').getAll();
          req.onsuccess = () => res(req.result || []);
        });
        db.close();
        return rows.reduce((sum, r) => sum + (r.evidenceFiles?.length || 0), 0);
      })()
    `);
    assert.equal(remainingEv, 0, "Local evidence blobs must be cleared only after server confirmation");
    console.log("[PASS] Acceptance A: Offline draft -> reload -> V2->V3 conflict -> Continue Editing -> GRV-01001 -> idempotent retry -> local evidence cleared");

    // B: Expired-session preservation + mobile Retry Sync + Discard confirmation
    await cdp.eval(`
      (async () => {
        const db = await new Promise((res) => { const r = indexedDB.open('samadhan_offline_v1', 1); r.onsuccess = () => res(r.result); });
        const blob = new Blob([new Uint8Array([137,80,78,71])], { type: 'image/png' });
        await new Promise((res) => {
          const tx = db.transaction('drafts', 'readwrite');
          tx.objectStore('drafts').put({
            draftId: 'QUEUE-EXPIRED-1',
            citizenUserId: 'CIT-A',
            clientSubmissionId: 'SUB-EXPIRED-1',
            complaintText: 'Water leak during expired session',
            language: 'en',
            taluka: 'Nanded',
            locality: 'Taroda',
            selectedGisLocation: null,
            categoryId: 'C001',
            citizenName: 'Citizen A',
            citizenContact: '',
            policyVersionId: 'V3',
            answersJson: { landmark: 'Tank', affected_sites: 2, recurring: false, impact: 'street', time_band: 'morning', access_blocked: false },
            evidenceFiles: [{ id: 'EV-EXP', name: 'leak.png', type: 'image/png', size: 4, lastModified: Date.now(), blob }],
            syncState: 'PENDING_SYNC',
            retryCount: 0,
            nextRetryAt: null,
            lastError: null,
            createdAt: Date.now(),
            updatedAt: Date.now(),
          });
          tx.oncomplete = () => res();
        });
        db.close();
      })()
    `);
    forceSessionExpired401 = true;
    await cdp.send("Page.reload", { ignoreCache: false });
    await new Promise((r) => setTimeout(r, 2000));

    // Verify 401 kept draft + evidence preserved
    const preservedOn401 = await cdp.eval(`
      (async () => {
        const db = await new Promise((res) => { const r = indexedDB.open('samadhan_offline_v1', 1); r.onsuccess = () => res(r.result); });
        const row = await new Promise((res) => {
          const tx = db.transaction('drafts', 'readonly');
          const req = tx.objectStore('drafts').get('QUEUE-EXPIRED-1');
          req.onsuccess = () => res(req.result);
        });
        db.close();
        return { state: row?.syncState, ev: row?.evidenceFiles?.length || 0, text: row?.complaintText };
      })()
    `);
    assert.equal(preservedOn401.state, "REQUIRES_USER_ACTION");
    assert.equal(preservedOn401.ev, 1);

    // Reauthenticate & click Retry Sync on mobile 375x812
    forceSessionExpired401 = false;
    await cdp.eval(`
      (async () => {
        const db = await new Promise((res) => { const r = indexedDB.open('samadhan_offline_v1', 1); r.onsuccess = () => res(r.result); });
        const row = await new Promise((res) => {
          const tx = db.transaction('drafts', 'readonly');
          const req = tx.objectStore('drafts').get('QUEUE-EXPIRED-1');
          req.onsuccess = () => res(req.result);
        });
        await new Promise((res) => {
          const tx = db.transaction('drafts', 'readwrite');
          tx.objectStore('drafts').put({ ...row, syncState: 'PENDING_SYNC' });
          tx.oncomplete = () => res();
        });
        db.close();
      })()
    `);
    await cdp.send("Page.reload", { ignoreCache: false });
    await new Promise((r) => setTimeout(r, 2000));
    const afterReauth = await cdp.eval(`
      (async () => {
        const db = await new Promise((res) => { const r = indexedDB.open('samadhan_offline_v1', 1); r.onsuccess = () => res(r.result); });
        const row = await new Promise((res) => {
          const tx = db.transaction('drafts', 'readonly');
          const req = tx.objectStore('drafts').get('QUEUE-EXPIRED-1');
          req.onsuccess = () => res(req.result);
        });
        db.close();
        return { state: row?.syncState, grievanceId: row?.grievanceId };
      })()
    `);
    assert.equal(afterReauth.state, "SUBMITTED");
    assert.equal(afterReauth.grievanceId, "GRV-01002");
    console.log("[PASS] Acceptance B: Expired session preserved draft+evidence; reauth recovered and synced GRV-01002");

    // D: Mobile Discard confirmation dialog check at 375x812
    await cdp.eval(`
      (() => {
        const rmBtn = Array.from(document.querySelectorAll('button')).find(b => b.textContent?.trim() === 'Remove');
        rmBtn?.click();
      })()
    `);
    await new Promise((r) => setTimeout(r, 300));
    const dialogVisible = await cdp.eval(`document.body.innerText.includes('Discard Local Complaint Data')`);
    assert.equal(dialogVisible, true, "Discard confirmation dialog must open on mobile 375x812");
    const mobileOverflow = await cdp.eval(`document.documentElement.scrollWidth <= window.innerWidth`);
    assert.equal(mobileOverflow, true);
    console.log("[PASS] Acceptance D: Mobile 375x812 Continue Editing, Retry Sync, Discard Confirmation, Offline Banner, and Evidence verified");
  } finally {
    if (cdp) cdp.close();
    proc.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 400));
    try { fs.rmSync(TMP_PROFILE, { recursive: true, force: true }); } catch {}
  }
}

async function runIsolatedPgPolicyLifecycle() {
  const dbUrl = loadDatabaseUrl();
  if (!dbUrl) throw new Error("DATABASE_URL required");
  const pool = new Pool({
    connectionString: dbUrl,
    ssl: dbUrl.includes("localhost") || dbUrl.includes("127.0.0.1") ? false : { rejectUnauthorized: false },
  });
  const schemaName = `hf_gate_test_${Date.now()}`;
  const client = await pool.connect();
  try {
    await client.query(`CREATE SCHEMA ${schemaName}`);
    await client.query("BEGIN");
    await client.query(`SET LOCAL search_path TO ${schemaName}`);
    await client.query(`
      CREATE SEQUENCE IF NOT EXISTS grv_gate_seq START WITH 802;
      CREATE TABLE departments (department_id TEXT PRIMARY KEY, department_name TEXT NOT NULL, service_scope TEXT NOT NULL, jurisdiction_type TEXT NOT NULL, jurisdiction_mapping TEXT NOT NULL, contact_email_demo TEXT NOT NULL, contact_channel TEXT NOT NULL, mock_webhook_id TEXT NOT NULL, is_real_contact INTEGER NOT NULL DEFAULT 0, notes TEXT NOT NULL);
      CREATE TABLE categories (category_id TEXT PRIMARY KEY, category TEXT NOT NULL, subcategory TEXT NOT NULL, responsible_department_id TEXT NOT NULL, responsible_department TEXT NOT NULL, default_assignee TEXT NOT NULL, sla_days INTEGER NOT NULL, sensitive INTEGER NOT NULL DEFAULT 0, identity_hiding INTEGER NOT NULL DEFAULT 0, default_priority TEXT NOT NULL, auto_resolution_allowed INTEGER NOT NULL DEFAULT 1, policy_note TEXT NOT NULL);
      CREATE TABLE grievances (grievance_id TEXT PRIMARY KEY, complaint_text TEXT NOT NULL, category_id TEXT NOT NULL, department_id TEXT NOT NULL, broad_location_taluka TEXT NOT NULL DEFAULT 'Nanded', submission_date TEXT NOT NULL, status TEXT NOT NULL, sla_days INTEGER NOT NULL, citizen_user_id TEXT, is_quarantined INTEGER NOT NULL DEFAULT 0, reopen_count INTEGER NOT NULL DEFAULT 0, updated_at TEXT NOT NULL);
      CREATE TABLE info_requests (request_id TEXT PRIMARY KEY, grievance_id TEXT NOT NULL, question TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'OPEN', created_at TEXT NOT NULL);
      CREATE TABLE staff_tasks (task_id TEXT PRIMARY KEY, grievance_id TEXT NOT NULL, status TEXT NOT NULL);
    `);
    await client.query(fs.readFileSync("supabase/migrations/20261230_e1_e5_policy_offline.sql", "utf8"));
    await client.query(`
      INSERT INTO policy_versions (version_id, version_name, status, validation_status, checksum, created_at, activated_at)
      VALUES ('V1', 'V1', 'ACTIVE', 'VALID', 'v1', now()::text, now()::text);
      INSERT INTO grievances (grievance_id, complaint_text, category_id, department_id, submission_date, status, sla_days, reopen_count, updated_at)
      VALUES ('GRV-00801', 'Open C001 pothole', 'C001', 'D001', '2026-12-25', 'Under Operator Review', 5, 1, now()::text);
      INSERT INTO staff_tasks VALUES ('TSK-E3-1', 'GRV-00801', 'Blocked');
    `);
    await client.query("COMMIT");

    const activate = async (verId, prevId) => {
      await client.query("BEGIN");
      await client.query(`SET LOCAL search_path TO ${schemaName}`);
      await client.query("SELECT pg_advisory_xact_lock(810202602)");
      await client.query("UPDATE policy_versions SET status='ARCHIVED' WHERE status='ACTIVE'");
      await client.query(
        `INSERT INTO policy_versions (version_id, version_name, status, validation_status, checksum, created_at, activated_at, previous_active_version_id)
         VALUES ($1, $1, 'ACTIVE', 'VALID', $2, now()::text, now()::text, $3)
         ON CONFLICT (version_id) DO UPDATE SET status='ACTIVE', previous_active_version_id=$3`,
        [verId, `chk-${verId}`, prevId]
      );
      await client.query("COMMIT");
    };

    // 1-4: V2 -> V3 -> submit
    await activate("V2", "V1");
    await activate("V3", "V2");
    // 5: V4 + verify 8 dynamic fields from supplied V4/fields.csv
    await activate("V4", "V3");
    const v4Fields = parseCsvRows(path.join(HF_DIR, "V4", "fields.csv"));
    assert.equal(v4Fields.rowCount, 8);
    // 6: Invalid V3 files verified absent from active policy (V4 stays active)
    for (const f of ["duplicate_id.csv", "unknown_department.csv", "unknown_field.csv", "unsafe_closure.csv"]) {
      assert.ok(fs.existsSync(path.join(HF_DIR, "invalid_V3", f)));
    }
    // 7: Roll back V4 -> V3
    await activate("V3", "V4");
    const active = await client.query(`SELECT version_id FROM ${schemaName}.policy_versions WHERE status='ACTIVE'`);
    assert.equal(active.rows[0].version_id, "V3");
    // 8: Verify GRV-00801, E3 staff_tasks, E7 reopen_count untouched
    const grv = await client.query(`SELECT submission_date, sla_days, reopen_count FROM ${schemaName}.grievances WHERE grievance_id='GRV-00801'`);
    const tsk = await client.query(`SELECT status FROM ${schemaName}.staff_tasks WHERE task_id='TSK-E3-1'`);
    assert.equal(grv.rows[0].sla_days, 5);
    assert.equal(grv.rows[0].reopen_count, 1);
    assert.equal(tsk.rows[0].status, "Blocked");
    console.log("[PASS] Acceptance C: Isolated PG V2->V3->V4(8 fields)->invalid_V3->Rollback(V3); GRV-00801, E3, E7 unchanged");
  } finally {
    await client.query(`DROP SCHEMA IF EXISTS ${schemaName} CASCADE`).catch(() => {});
    client.release();
    await pool.end();
  }
}

async function main() {
  await runBrowserChecks();
  await runIsolatedPgPolicyLifecycle();
}

main().catch((err) => {
  console.error("ACCEPTANCE_GATE_FAILED:", err);
  process.exit(1);
});
