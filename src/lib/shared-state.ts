import { getDb } from "@/lib/db";

const SESSION_MAX_AGE_SEC = 2 * 60 * 60;

let rateTableReady = false;
let rateTablePromise: Promise<void> | null = null;

function getRedisRestConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL?.trim();
  const token = process.env.UPSTASH_REDIS_REST_TOKEN?.trim();
  if (!url || !token) return null;
  return { url: url.replace(/\/$/, ""), token };
}

export function isSharedRedisConfigured(): boolean {
  return Boolean(getRedisRestConfig());
}

async function redisCommand(command: (string | number)[]): Promise<unknown> {
  const cfg = getRedisRestConfig();
  if (!cfg) throw new Error("REDIS_NOT_CONFIGURED");
  const resp = await fetch(cfg.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
    signal: AbortSignal.timeout(2_500),
  });
  if (!resp.ok) {
    throw new Error(`REDIS_HTTP_${resp.status}`);
  }
  const json = (await resp.json()) as { result?: unknown; error?: string };
  if (json.error) throw new Error(json.error);
  return json.result;
}

async function ensureRateLimitTable(): Promise<void> {
  if (rateTableReady) return;
  if (!rateTablePromise) {
    rateTablePromise = (async () => {
      const db = await getDb();
      const exists = await db.get<{ reg: string | null }>("SELECT to_regclass('rate_limits')::text AS reg");
      if (!exists?.reg) {
        await db.exec(
          `CREATE TABLE IF NOT EXISTS rate_limits (
            rate_key TEXT PRIMARY KEY,
            count INT NOT NULL,
            reset_at BIGINT NOT NULL
          )`
        );
      }
      rateTableReady = true;
    })().catch((err) => {
      rateTablePromise = null;
      throw err;
    });
  }
  return rateTablePromise;
}

/**
 * Marks a session as revoked in shared Redis (if configured).
 * PostgreSQL user_sessions.status = 'REVOKED' is always updated by the caller.
 */
export async function markSharedSessionRevoked(sessionId: string): Promise<void> {
  if (!sessionId) return;
  if (isSharedRedisConfigured()) {
    await redisCommand(["SET", `revoked:ses:${sessionId}`, "1", "EX", SESSION_MAX_AGE_SEC]);
  }
}

/**
 * Checks whether a session has been revoked in shared Redis.
 * Fail-closed: if Redis is configured and unreachable, treats session as unusable.
 */
export async function checkSharedSessionRevoked(sessionId: string): Promise<{ revoked: boolean; storeError: boolean }> {
  if (!isSharedRedisConfigured()) {
    return { revoked: false, storeError: false };
  }
  try {
    const val = await redisCommand(["GET", `revoked:ses:${sessionId}`]);
    return { revoked: val === "1" || val === 1, storeError: false };
  } catch {
    return { revoked: true, storeError: true };
  }
}

export interface DistributedRateLimitResult {
  allowed: boolean;
  count: number;
  retryAfterSec: number;
  backend: "redis" | "postgres" | "fail-closed";
}

/**
 * Atomic cross-instance rate limiter using Redis (when configured) or PostgreSQL UPSERT.
 * Fail-closed by default for security-sensitive routes if the shared store is unavailable.
 */
export async function consumeDistributedRateLimit(opts: {
  key: string;
  limit: number;
  windowMs: number;
  failClosed?: boolean;
}): Promise<DistributedRateLimitResult> {
  const { key, limit, windowMs, failClosed = true } = opts;
  const now = Date.now();
  const windowSec = Math.max(1, Math.ceil(windowMs / 1000));

  if (isSharedRedisConfigured()) {
    try {
      const rKey = `rl:${key}`;
      const count = Number(await redisCommand(["INCR", rKey]));
      if (count === 1) {
        await redisCommand(["EXPIRE", rKey, windowSec]);
      }
      const ttlRaw = Number(await redisCommand(["TTL", rKey]));
      const retryAfterSec = ttlRaw > 0 ? ttlRaw : windowSec;
      return {
        allowed: count <= limit,
        count,
        retryAfterSec,
        backend: "redis",
      };
    } catch {
      return {
        allowed: !failClosed,
        count: failClosed ? limit + 1 : 0,
        retryAfterSec: 60,
        backend: "fail-closed",
      };
    }
  }

  try {
    await ensureRateLimitTable();
    const db = await getDb();
    const nextResetAt = now + windowMs;
    const row = await db
      .prepare(
        `INSERT INTO rate_limits (rate_key, count, reset_at)
         VALUES (?, 1, ?)
         ON CONFLICT (rate_key) DO UPDATE
           SET count = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.count + 1 END,
               reset_at = CASE WHEN rate_limits.reset_at <= ? THEN ? ELSE rate_limits.reset_at END
         RETURNING count, reset_at`
      )
      .get<{ count: number; reset_at: number }>(key, nextResetAt, now, now, nextResetAt);

    const count = Number(row?.count ?? 1);
    const resetAt = Number(row?.reset_at ?? nextResetAt);
    return {
      allowed: count <= limit,
      count,
      retryAfterSec: Math.max(1, Math.ceil((resetAt - now) / 1000)),
      backend: "postgres",
    };
  } catch {
    rateTableReady = false;
    rateTablePromise = null;
    return {
      allowed: !failClosed,
      count: failClosed ? limit + 1 : 0,
      retryAfterSec: 60,
      backend: "fail-closed",
    };
  }
}

export async function checkDistributedCounter(opts: {
  key: string;
  limit: number;
  failClosed?: boolean;
}): Promise<DistributedRateLimitResult> {
  const { key, limit, failClosed = true } = opts;
  const now = Date.now();

  if (isSharedRedisConfigured()) {
    try {
      const rKey = `rl:${key}`;
      const raw = await redisCommand(["GET", rKey]);
      const count = raw ? Number(raw) : 0;
      if (count >= limit) {
        const ttlRaw = Number(await redisCommand(["TTL", rKey]));
        return {
          allowed: false,
          count,
          retryAfterSec: ttlRaw > 0 ? ttlRaw : 60,
          backend: "redis",
        };
      }
      return { allowed: true, count, retryAfterSec: 0, backend: "redis" };
    } catch {
      return { allowed: !failClosed, count: 0, retryAfterSec: 60, backend: "fail-closed" };
    }
  }

  try {
    await ensureRateLimitTable();
    const db = await getDb();
    const row = await db
      .prepare("SELECT count, reset_at FROM rate_limits WHERE rate_key = ? LIMIT 1")
      .get<{ count: number; reset_at: number }>(key);
    if (!row || Number(row.reset_at) <= now) {
      return { allowed: true, count: 0, retryAfterSec: 0, backend: "postgres" };
    }
    const count = Number(row.count);
    return {
      allowed: count < limit,
      count,
      retryAfterSec: Math.max(1, Math.ceil((Number(row.reset_at) - now) / 1000)),
      backend: "postgres",
    };
  } catch {
    rateTableReady = false;
    rateTablePromise = null;
    return { allowed: !failClosed, count: 0, retryAfterSec: 60, backend: "fail-closed" };
  }
}

export async function resetDistributedRateLimit(key: string): Promise<void> {
  if (isSharedRedisConfigured()) {
    await redisCommand(["DEL", `rl:${key}`]).catch(() => {});
    return;
  }
  try {
    await ensureRateLimitTable();
    const db = await getDb();
    await db.prepare("DELETE FROM rate_limits WHERE rate_key = ?").run(key);
  } catch {
    // ignore cleanup errors
  }
}
