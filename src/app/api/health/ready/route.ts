import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getCachedAsync } from "@/lib/server-cache";

export const dynamic = "force-dynamic";

const READY_TIMEOUT_MS = 3000;

export async function GET() {
  const t0 = performance.now();
  try {
    // Coalesce concurrent readiness probes within a 1s window so probe bursts do not stampede pg.Pool
    const result = await getCachedAsync("health:ready", 1000, async () => {
      const db = await getDb();
      const q0 = performance.now();
      await Promise.race([
        db.get("SELECT 1 AS ok"),
        new Promise((_, reject) =>
          setTimeout(() => reject(new Error("Readiness DB check timed out")), READY_TIMEOUT_MS)
        ),
      ]);
      return { dbLatencyMs: Math.round(performance.now() - q0) };
    });
    return NextResponse.json(
      {
        ok: true,
        status: "ready",
        dbLatencyMs: result.dbLatencyMs,
        totalMs: Math.round(performance.now() - t0),
        timestamp: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        status: "unavailable",
        dbLatencyMs: Math.round(performance.now() - t0),
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
