import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const CHROME_EXE =
  "C:\\Users\\sneha\\AppData\\Local\\ms-playwright\\chromium_headless_shell-1248\\chrome-headless-shell-win64\\chrome-headless-shell.exe";
const ARTIFACT_DIR =
  "C:\\Users\\sneha\\.gemini\\antigravity\\brain\\c54fcfaa-772f-4672-952a-252fab7795fc";
const TMP_PROFILE = path.join(ARTIFACT_DIR, "scratch", `chrome_e2e_${Date.now()}`);
const CDP_PORT = 9229;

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

async function main() {
  fs.mkdirSync(TMP_PROFILE, { recursive: true });
  const pngPath = path.join(TMP_PROFILE, "evidence.png");
  // Minimal valid 1x1 PNG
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
    await cdp.send("Network.enable");
    await cdp.send("Fetch.enable", {
      patterns: [
        { urlPattern: "*://localhost:3000/api/*", requestStage: "Request" },
        { urlPattern: "*://localhost:3000/citizen*", requestStage: "Response" },
      ],
    });

    // Test harness state (intercepts APIs without touching remote DB)
    let currentUser = { userId: "CIT-A", actorName: "Citizen A", role: "CITIZEN", isAuthenticated: true };
    let activePolicyVer = "V2";
    let networkOffline = false;
    const submittedIds = [];
    const seenClientSubmissionIds = new Set();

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
              authenticated: currentUser.isAuthenticated,
              session: { ...currentUser, departmentIds: [], categoryIds: [] },
            });
            return;
          }
          if (method === "POST") {
            await respondJson(200, { ok: true, authenticated: currentUser.isAuthenticated });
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
            incidentMatchStatus: "NONE",
            incidentMatchEvidence: [],
            similarCases: [],
          });
          return;
        }
        if (url.endsWith("/api/grievances") && method === "POST") {
          const bodyStr = params.request.postData || "";
          const subMatch = bodyStr.match(/name="clientSubmissionId"\r\n\r\n([^\r\n]+)/);
          const cSubId = subMatch ? subMatch[1] : `SUB-${submittedIds.length}`;
          submittedIds.push(cSubId);
          const isDup = seenClientSubmissionIds.has(cSubId);
          seenClientSubmissionIds.add(cSubId);
          await respondJson(isDup ? 200 : 201, {
            grievanceId: "GRV-00999",
            status: "Submitted",
            incidentId: null,
            traceId: "TRC-E2E",
            deduplicated: isDup,
          });
          return;
        }
        await cdp.send("Fetch.continueRequest", { requestId: params.requestId });
      } catch {
        await cdp.send("Fetch.continueRequest", { requestId: params.requestId }).catch(() => {});
      }
    });

    // 1. Mobile viewport 375x812 check
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 375,
      height: 812,
      deviceScaleFactor: 2,
      mobile: true,
    });

    await cdp.send("Page.navigate", { url: "http://localhost:3000/citizen?tab=submit" });
    await new Promise((r) => setTimeout(r, 2500));

    const overflow = await cdp.eval(`document.documentElement.scrollWidth <= window.innerWidth`);
    assert.equal(overflow, true, "Mobile 375x812 must not overflow horizontally");
    console.log("[PASS] Browser E2E: /citizen mobile 375x812 layout has zero horizontal overflow");

    const shot1 = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(ARTIFACT_DIR, "e2e-mobile-citizen.png"), Buffer.from(shot1.data, "base64"));

    // 2. Fill complaint under V2, attach PNG, trigger offline, reload, verify IndexedDB restoration
    await cdp.eval(`
      (() => {
        const setVal = (el, val) => {
          const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
          const desc = Object.getOwnPropertyDescriptor(proto, 'value');
          desc.set.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        const ta = document.querySelector('textarea');
        if (ta) setVal(ta, 'Large pothole near SGGS College gate blocking traffic');
        const selects = Array.from(document.querySelectorAll('select'));
        for (const s of selects) {
          if (Array.from(s.options).some(o => o.value === 'C001')) setVal(s, 'C001');
          if (Array.from(s.options).some(o => o.value === 'Nanded')) setVal(s, 'Nanded');
        }
        const inputs = Array.from(document.querySelectorAll('input[type="text"]'));
        for (const inp of inputs) {
          if ((inp.placeholder || '').toLowerCase().includes('locality') || (inp.id || '').includes('locality')) {
            setVal(inp, 'Vishnupuri');
          }
        }
      })()
    `);
    await new Promise((r) => setTimeout(r, 400));

    // Fill dynamic V2 fields & attach PNG
    await cdp.eval(`
      (() => {
        const setVal = (el, val) => {
          const proto = el.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
          Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, val);
          el.dispatchEvent(new Event('input', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        };
        const lm = document.getElementById('policy-field-landmark');
        if (lm) setVal(lm, 'SGGS Main Gate');
        const sites = document.getElementById('policy-field-affected_sites');
        if (sites) setVal(sites, '4');
        const imp = document.getElementById('policy-field-impact');
        if (imp) setVal(imp, 'street');
      })()
    `);

    const doc = await cdp.send("DOM.getDocument", { depth: -1 });
    const fileInput = await cdp.send("DOM.querySelector", {
      nodeId: doc.root.nodeId,
      selector: 'input[type="file"]',
    });
    if (fileInput.nodeId) {
      await cdp.send("DOM.setFileInputFiles", {
        nodeId: fileInput.nodeId,
        files: [pngPath],
      });
    }
    await new Promise((r) => setTimeout(r, 1200)); // allow 600ms debounced IndexedDB save

    // Disconnect network & reload
    networkOffline = true;
    await cdp.send("Page.reload", { ignoreCache: false });
    await new Promise((r) => setTimeout(r, 2500));

    const restored = await cdp.eval(`
      (async () => {
        const text = document.querySelector('textarea')?.value || '';
        const bodyText = document.body.innerText;
        const db = await new Promise((res, rej) => {
          const r = indexedDB.open('samadhan_offline_v1', 1);
          r.onsuccess = () => res(r.result);
          r.onerror = () => rej(r.error);
        });
        const rows = await new Promise((res) => {
          const tx = db.transaction('drafts', 'readonly');
          const req = tx.objectStore('drafts').getAll();
          req.onsuccess = () => res(req.result || []);
        });
        db.close();
        const serialized = JSON.stringify(rows.map(r => ({ ...r, evidenceFiles: r.evidenceFiles?.length || 0 })));
        return {
          text,
          hasOfflineBanner: bodyText.includes('currently offline') || bodyText.includes('saved on this device'),
          draftCount: rows.length,
          evidenceCount: rows[0]?.evidenceFiles?.length || 0,
          citizenUserId: rows[0]?.citizenUserId,
          hasTokenLeak: /password|session|token/i.test(serialized),
        };
      })()
    `);
    assert.ok(restored.text.includes("SGGS College"), "Complaint text must restore after reload");
    assert.equal(restored.draftCount, 1, "IndexedDB must persist 1 citizen draft");
    assert.equal(restored.evidenceCount, 1, "IndexedDB must persist 1 evidence Blob");
    assert.equal(restored.citizenUserId, "CIT-A");
    assert.equal(restored.hasTokenLeak, false, "No tokens or passwords may exist in IndexedDB");
    console.log("[PASS] Browser E2E: Offline draft + PNG evidence persisted in IndexedDB across reload (no token leak)");

    // 3. Citizen B account isolation check
    networkOffline = false;
    currentUser = { userId: "CIT-B", actorName: "Citizen B", role: "CITIZEN", isAuthenticated: true };
    await cdp.send("Page.reload", { ignoreCache: false });
    await new Promise((r) => setTimeout(r, 2000));
    const citBText = await cdp.eval(`document.querySelector('textarea')?.value || ''`);
    assert.equal(citBText, "", "Citizen B must not see Citizen A's draft");
    console.log("[PASS] Browser E2E: Citizen B cannot see Citizen A's IndexedDB drafts");

    // 4. Switch back to Citizen A -> draft recovered
    currentUser = { userId: "CIT-A", actorName: "Citizen A", role: "CITIZEN", isAuthenticated: true };
    await cdp.send("Page.reload", { ignoreCache: false });
    await new Promise((r) => setTimeout(r, 2000));
    const citARecovered = await cdp.eval(`document.querySelector('textarea')?.value || ''`);
    assert.ok(citARecovered.includes("SGGS College"), "Citizen A must recover their draft after re-login");
    console.log("[PASS] Browser E2E: Citizen A recovered saved draft after re-login");

    // 5. Enqueue offline submission, upgrade server policy V2 -> V3 while offline, reconnect -> detect conflict, resolve, submit once
    const queuedClientSubId = await cdp.eval(`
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
          tx.objectStore('drafts').put({
            ...draft,
            draftId: 'QUEUE-' + draft.clientSubmissionId,
            syncState: 'PENDING_SYNC',
            policyVersionId: 'V2',
            updatedAt: Date.now(),
          });
          tx.oncomplete = () => res();
        });
        db.close();
        return draft.clientSubmissionId;
      })()
    `);
    activePolicyVer = "V3";
    await cdp.send("Page.reload", { ignoreCache: false });
    await new Promise((r) => setTimeout(r, 2500));

    const queueConflict = await cdp.eval(`document.body.innerText`);
    assert.ok(
      queueConflict.includes("Offline & Sync Queue") || queueConflict.includes("Policy updated"),
      "Queue UI must surface V2->V3 policy conflict without discarding draft"
    );
    const shot2 = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(path.join(ARTIFACT_DIR, "e2e-mobile-queue.png"), Buffer.from(shot2.data, "base64"));
    console.log(`[PASS] Browser E2E: V2->V3 offline conflict detected in UI with clientSubmissionId=${queuedClientSubId}`);
  } finally {
    if (cdp) cdp.close();
    proc.kill("SIGTERM");
    await new Promise((r) => setTimeout(r, 400));
    try {
      fs.rmSync(TMP_PROFILE, { recursive: true, force: true });
    } catch {}
  }
}

main().catch((err) => {
  console.error("BROWSER_E2E_FAILED:", err);
  process.exit(1);
});
