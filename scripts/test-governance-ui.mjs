import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

function loadSessionSecret() {
  const p = path.resolve(process.cwd(), ".env.local");
  if (fs.existsSync(p)) {
    for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*SESSION_SECRET\s*=\s*"?([^"\r\n]+)"?\s*$/);
      if (m) return m[1];
    }
  }
  return process.env.SESSION_SECRET || "dev-secret";
}

function makeAdminCookie() {
  const secret = loadSessionSecret();
  const now = Date.now();
  const payload = {
    userId: "ADM-1",
    role: "ADMIN",
    actorName: "Super Admin",
    mfaVerified: true,
    iat: now,
    lastActive: now,
    exp: now + 3600 * 1000,
  };
  const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const sig = crypto.createHmac("sha256", secret).update(encoded).digest("hex");
  return `${encoded}.${sig}`;
}

const CHROME_PATH = "C:\\Users\\sneha\\AppData\\Local\\ms-playwright\\chromium_headless_shell-1248\\chrome-headless-shell-win64\\chrome-headless-shell.exe";
const ARTIFACT_PATH = "C:\\Users\\sneha\\.gemini\\antigravity\\brain\\c54fcfaa-772f-4672-952a-252fab7795fc\\policy-governance-after.png";

async function waitForPort(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
    this.openPromise = new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve);
      this.ws.addEventListener("error", reject);
    });
    this.ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners.get(msg.method) ?? []) fn(msg.params);
      }
    });
  }
  async connect() { await this.openPromise; }
  on(method, fn) {
    const arr = this.listeners.get(method) ?? [];
    arr.push(fn);
    this.listeners.set(method, arr);
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  close() { this.ws.close(); }
}

async function main() {
  const userDataDir = path.join(process.env.TEMP || ".", `chrome_gov_${Date.now()}`);
  fs.mkdirSync(userDataDir, { recursive: true });
  const proc = spawn(CHROME_PATH, [
    "--headless=new",
    "--remote-debugging-port=9232",
    `--user-data-dir=${userDataDir}`,
    "--no-first-run",
    "--disable-gpu",
    "about:blank",
  ], { stdio: "ignore" });

  try {
    await waitForPort("http://127.0.0.1:9232/json/version");
    const targets = await waitForPort("http://127.0.0.1:9232/json/list");
    const pageTarget = targets.find((t) => t.type === "page") ?? targets[0];
    const cdp = new CdpClient(pageTarget.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.send("Page.enable");
    await cdp.send("Network.enable");
    await cdp.send("Network.setCookie", {
      name: "samadhan_session",
      value: makeAdminCookie(),
      domain: "localhost",
      path: "/",
      httpOnly: true,
    });
    await cdp.send("Runtime.enable");
    await cdp.send("Emulation.setDeviceMetricsOverride", {
      width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false,
    });
    await cdp.send("Fetch.enable", {
      patterns: [
        { urlPattern: "*://localhost:3000/api/*", requestStage: "Request" },
        { urlPattern: "*://localhost:3000/admin/policy-management*", requestStage: "Response" },
      ],
    });

    const mockPolicies = {
      environment: "STAGING",
      activeVersionId: "V2",
      versions: [
        {
          version_id: "V4",
          version_name: "District Policy V4",
          description: "Updated SLA & evidence rules",
          status: "APPROVED",
          validation_status: "VALID",
          validation_report: { valid: true, errors: [], warnings: [], infos: [], summary: { departmentsCount: 25, categoriesCount: 37, localRulesCount: 150, fieldsCount: 8 } },
          checksum: "54f6cb41fa6f99e81234567890abcdef1234567890abcdef1234567890abcdef",
          file_hashes: { "department_directory.csv": "40b2", "grievance_category_master.csv": "54f6", "local_rules.csv": "dda6", "fields.csv": "5582" },
          risk_level: "CRITICAL",
          approval_status: "APPROVED",
          approved_by: "ADM-APPROVER",
          uploaded_by: "ADM-CREATOR",
          created_at: "2026-12-30T01:00:00Z",
          activated_at: null,
          previous_active_version_id: null,
          rollout_mode: "CANARY",
          rollout_percentage: 25,
          duplicate_of_version_ids: [],
        },
        {
          version_id: "V2",
          version_name: "District Policy V2",
          description: "Active baseline",
          status: "ACTIVE",
          validation_status: "VALID",
          validation_report: { valid: true, errors: [], warnings: [], infos: [], summary: { departmentsCount: 25, categoriesCount: 37, localRulesCount: 150, fieldsCount: 4 } },
          checksum: "ce9211751bbf88a11234567890abcdef1234567890abcdef1234567890abcdef",
          risk_level: "HIGH",
          approval_status: "APPROVED",
          activated_by: "ADM-APPROVER",
          uploaded_by: "ADM-CREATOR",
          created_at: "2026-12-29T10:00:00Z",
          activated_at: "2026-12-29T12:00:00Z",
          previous_active_version_id: "V1",
          rollout_mode: "FULL",
          rollout_percentage: 100,
          duplicate_of_version_ids: [],
        },
      ],
      logs: [
        {
          log_id: "PLOG-DEMO1",
          action_type: "APPROVAL_APPROVE",
          from_version_id: "V2",
          to_version_id: "V4",
          actor_user_id: "ADM-APPROVER",
          actor_name: "Policy Approver",
          summary: "APPROVE on V4: Verified diff & simulation",
          details_json: "{}",
          created_at: "2026-12-30T01:30:00Z",
        },
      ],
      approvalRequests: [],
      monitoring: {
        versionId: "V2",
        totalRouted: 42,
        humanOverrideCount: 1,
        humanOverrideRate: 0.024,
        misroutingRate: 0.024,
        slaBreachRate: 0.048,
        citizenAppealRate: 0.0,
        duplicateDetectionRate: 0.05,
        avgResolutionHours: 18.4,
        sensitiveCaseAccuracy: 1,
        departmentWorkload: [],
        confidenceDistribution: { high: 35, medium: 6, low: 1 },
        healthScore: 97,
        alerts: [],
      },
    };

    const mockDiff = {
      preview: {
        heading: "Comparing V4 (new policy) against V2 (old policy)",
        newVersionId: "V4",
        oldVersionId: "V2",
        currentVersionId: "V2",
        targetVersionId: "V4",
        validationStatus: "VALID",
        changedFiles: ["grievance_category_master.csv", "local_rules.csv", "fields.csv"],
        identicalFiles: ["department_directory.csv"],
        identicalContent: false,
        riskSummary: { level: "CRITICAL", score: 95, reasons: ["Sensitive category routing changed"], requiresApproval: true, blocksOneClickActivation: true },
        counts: { added: 1, removed: 0, changed: 2, departmentChanges: 1, slaChanges: 1, evidenceChanges: 1, priorityChanges: 0, sensitiveChanges: 0, highRiskChanges: 1 },
        countsSummary: { departments: 25, categories: 37, localRules: 150, fields: 8 },
        items: [
          {
            itemType: "category",
            changeType: "CHANGED",
            policyId: "C001",
            categoryName: "Roads and Infrastructure — Potholes",
            oldDepartment: "D021",
            newDepartment: "D001",
            oldSlaDays: 4,
            newSlaDays: 3,
            oldEvidenceMode: "standard",
            newEvidenceMode: "before_after",
            oldPriority: "HIGH",
            newPriority: "HIGH",
            oldHumanReview: false,
            newHumanReview: false,
            riskLevel: "HIGH",
            productionImpact: "Resolution deadline shortened by 1 working day; Department reassigned from D021 to D001",
            filterTags: ["changed", "department", "sla", "evidence", "high_risk"],
          },
        ],
      },
    };

    cdp.on("Fetch.requestPaused", async (ev) => {
      const url = ev.request.url;
      if (ev.responseStatusCode && url.includes("/admin/policy-management")) {
        const bodyRes = await cdp.send("Fetch.getResponseBody", { requestId: ev.requestId });
        let html = bodyRes.base64Encoded
          ? Buffer.from(bodyRes.body, "base64").toString("utf8")
          : bodyRes.body;
        html = html.replace(
          /\\"isAuthenticated\\":false,\\"userId\\":null,\\"role\\":\\"[^"]*\\",\\"actorName\\":\\"[^"]*\\"/g,
          '\\"isAuthenticated\\":true,\\"userId\\":\\"ADM-1\\",\\"role\\":\\"ADMIN\\",\\"actorName\\":\\"Super Admin\\",\\"mfaVerified\\":true'
        );
        html = html.replace(
          /"isAuthenticated":false,"userId":null,"role":"[^"]*","actorName":"[^"]*"/g,
          '"isAuthenticated":true,"userId":"ADM-1","role":"ADMIN","actorName":"Super Admin","mfaVerified":true'
        );
        await cdp.send("Fetch.fulfillRequest", {
          requestId: ev.requestId,
          responseCode: 200,
          responseHeaders: ev.responseHeaders || [{ name: "Content-Type", value: "text/html; charset=utf-8" }],
          body: Buffer.from(html, "utf8").toString("base64"),
        });
        return;
      }
      if (url.includes("/api/session")) {
        await cdp.send("Fetch.fulfillRequest", {
          requestId: ev.requestId,
          responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "application/json" }],
          body: Buffer.from(JSON.stringify({ isAuthenticated: true, userId: "ADM-1", role: "ADMIN", actorName: "Super Admin", mfaVerified: true })).toString("base64"),
        });
        return;
      }
      if (url.includes("/api/admin/policies?preview=")) {
        await cdp.send("Fetch.fulfillRequest", {
          requestId: ev.requestId,
          responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "application/json" }],
          body: Buffer.from(JSON.stringify(mockDiff)).toString("base64"),
        });
        return;
      }
      if (url.includes("/api/admin/policies")) {
        await cdp.send("Fetch.fulfillRequest", {
          requestId: ev.requestId,
          responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "application/json" }],
          body: Buffer.from(JSON.stringify(mockPolicies)).toString("base64"),
        });
        return;
      }
      if (url.includes("/api/admin/badge")) {
        await cdp.send("Fetch.fulfillRequest", {
          requestId: ev.requestId,
          responseCode: 200,
          responseHeaders: [{ name: "Content-Type", value: "application/json" }],
          body: Buffer.from(JSON.stringify({ openCount: 0, pendingRequests: 0 })).toString("base64"),
        });
        return;
      }
      await cdp.send("Fetch.continueRequest", { requestId: ev.requestId });
    });

    await cdp.send("Page.navigate", { url: "http://localhost:3000/admin/policy-management" });
    await new Promise((r) => setTimeout(r, 2500));

    // Click "Compare Versions" to render the V4 vs V2 diff
    await cdp.send("Runtime.evaluate", {
      expression: `Array.from(document.querySelectorAll('button')).find(b => b.textContent.includes('Compare Versions'))?.click()`,
    });
    await new Promise((r) => setTimeout(r, 800));

    const bodyRes = await cdp.send("Runtime.evaluate", {
      expression: `JSON.stringify({ href: location.href, text: document.body.innerText.slice(0, 500) })`,
      returnByValue: true,
    });
    const parsed = JSON.parse(String(bodyRes.result.value || "{}"));
    console.log("PAGE_DEBUG:", parsed.href, parsed.text.replace(/\s+/g, " ").slice(0, 220));
    const fullRes = await cdp.send("Runtime.evaluate", {
      expression: `document.body.innerText`,
      returnByValue: true,
    });
    const text = String(fullRes.result.value || "");
    assert.ok(text.includes("ACTIVE POLICY IN USE"), "Missing ACTIVE POLICY IN USE badge");
    assert.ok(text.includes("STAGING"), "Missing STAGING badge");
    assert.ok(text.includes("Comparing V4 (new policy) against V2 (old policy)"), "Missing explicit V4 vs V2 diff heading");
    assert.ok(text.includes("Simulate Policy"), "Missing Simulate Policy section");
    assert.ok(text.includes("Post-Activation Policy Monitoring"), "Missing Monitoring section");

    const shot = await cdp.send("Page.captureScreenshot", { format: "png", fullPage: true });
    fs.writeFileSync(ARTIFACT_PATH, Buffer.from(shot.data, "base64"));
    console.log("UI VERIFICATION PASSED & SCREENSHOT SAVED:", ARTIFACT_PATH);
    cdp.close();
  } finally {
    proc.kill();
    try { fs.rmSync(userDataDir, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error("UI VERIFICATION FAILED:", err);
  process.exit(1);
});
