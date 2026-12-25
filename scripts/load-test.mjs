/**
 * Controlled Staging Load-Testing Suite (Stage 4)
 * Scenarios: live | ready | health | meta | auth | grievances | analytics | map | mixed
 *
 * Features:
 * - Optional --warmup=N pre-warm phase before measurement starts
 * - Fixed --requests=N or fixed --durationSec=S
 * - Identical deterministic endpoint distribution in mixed mode
 * - Explicit timeout & error tracking
 */
const args = Object.fromEntries(
  process.argv.slice(2).map((a) => {
    const [k, v] = a.replace(/^--/, "").split("=");
    return [k, v ?? "true"];
  })
);

const BASE = args.base || "http://localhost:3000";
const CONCURRENCY = Math.max(1, Number(args.concurrency || 10));
const TOTAL_REQUESTS = Math.max(CONCURRENCY, Number(args.requests || 100));
const DURATION_SEC = Number(args.durationSec || 0);
const WARMUP = Math.max(0, Number(args.warmup || 0));
const SCENARIO = args.scenario || "health";
const THINK_MS = Math.max(0, Number(args.thinkMs || 0));
const TIMEOUT_MS = Math.max(1000, Number(args.timeoutMs || 10000));

function pct(sorted, p) {
  if (sorted.length === 0) return 0;
  return Math.round(sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))]);
}

async function getOfficerCookie() {
  const res = await fetch(`${BASE}/api/session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: "USR-OFF-D001", password: "Officer@D001!" }),
  });
  return res.headers.get("set-cookie")?.split(";")[0] ?? "";
}

async function timedFetch(fn) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  const t0 = performance.now();
  try {
    const res = await fn(ctrl.signal);
    await res.arrayBuffer();
    return { ok: res.ok, ms: performance.now() - t0 };
  } catch {
    return { ok: false, ms: performance.now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

async function main() {
  const needsCookie = ["grievances", "analytics", "map", "mixed"].includes(SCENARIO);
  const cookie = needsCookie ? await getOfficerCookie() : "";

  const endpoints = {
    live: (signal) => fetch(`${BASE}/api/health/live`, { signal }),
    ready: (signal) => fetch(`${BASE}/api/health/ready`, { signal }),
    health: (signal) => fetch(`${BASE}/api/health`, { signal }),
    meta: (signal) => fetch(`${BASE}/api/meta`, { signal }),
    auth: (signal) =>
      fetch(`${BASE}/api/session`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: "USR-OFF-D001", password: "Officer@D001!" }),
        signal,
      }),
    grievances: (signal) =>
      fetch(`${BASE}/api/grievances?page=1&pageSize=15`, { headers: { Cookie: cookie }, signal }),
    analytics: (signal) =>
      fetch(`${BASE}/api/staff/analytics`, { headers: { Cookie: cookie }, signal }),
    map: (signal) => fetch(`${BASE}/api/staff/map`, { headers: { Cookie: cookie }, signal }),
  };

  // Fixed deterministic 6-slot distribution for mixed runs
  const mixedPool = [
    endpoints.live,
    endpoints.meta,
    endpoints.grievances,
    endpoints.grievances,
    endpoints.analytics,
    endpoints.map,
  ];

  // Warm-up phase (excluded from measured stats)
  if (WARMUP > 0) {
    for (let i = 0; i < WARMUP; i++) {
      const fn =
        SCENARIO === "mixed"
          ? mixedPool[i % mixedPool.length]
          : endpoints[SCENARIO] || endpoints.health;
      await timedFetch(fn);
    }
  }

  const latencies = [];
  let okCount = 0;
  let errCount = 0;
  let nextIdx = 0;
  const tStart = performance.now();
  const stopAt = DURATION_SEC > 0 ? tStart + DURATION_SEC * 1000 : Infinity;

  async function worker() {
    while (true) {
      if (DURATION_SEC > 0) {
        if (performance.now() >= stopAt) break;
      } else {
        if (nextIdx >= TOTAL_REQUESTS) break;
      }
      const idx = nextIdx++;
      const fn =
        SCENARIO === "mixed"
          ? mixedPool[idx % mixedPool.length]
          : endpoints[SCENARIO] || endpoints.health;
      const r = await timedFetch(fn);
      if (r.ok) okCount++;
      else errCount++;
      latencies.push(r.ms);
      if (THINK_MS > 0) await new Promise((res) => setTimeout(res, THINK_MS));
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const totalSec = (performance.now() - tStart) / 1000;
  const measuredTotal = okCount + errCount;
  latencies.sort((a, b) => a - b);
  const avg = Math.round(latencies.reduce((a, b) => a + b, 0) / Math.max(1, latencies.length));

  console.log(
    JSON.stringify({
      scenario: SCENARIO,
      cacheState: WARMUP > 0 ? "warm" : "cold",
      warmupCount: WARMUP,
      concurrency: CONCURRENCY,
      totalRequests: measuredTotal,
      durationSec: Number(totalSec.toFixed(2)),
      rps: Number((measuredTotal / Math.max(0.001, totalSec)).toFixed(1)),
      okCount,
      errCount,
      errorRatePct: Number(((errCount / Math.max(1, measuredTotal)) * 100).toFixed(2)),
      avgMs: avg,
      p50Ms: pct(latencies, 50),
      p90Ms: pct(latencies, 90),
      p95Ms: pct(latencies, 95),
      p99Ms: pct(latencies, 99),
    })
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
