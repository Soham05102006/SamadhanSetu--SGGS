import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getDb, getPoolStats } from "@/lib/db";
import { getCacheMetrics } from "@/lib/server-cache";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const t0 = performance.now();
  const healthToken = process.env.HEALTH_CHECK_TOKEN?.trim();
  const reqToken = req.headers.get("x-health-token")?.trim();
  const hasToken = Boolean(healthToken && reqToken && reqToken === healthToken);

  let isAdmin = false;
  if (!hasToken) {
    const session = await getSessionContext().catch(() => null);
    isAdmin = Boolean(session?.isAuthenticated && session.role === "ADMIN");
  }
  const authorizedForDiagnostics = hasToken || isAdmin;

  try {
    const db = await getDb();
    await db.get("SELECT 1 AS ok");
    const dbLatencyMs = Math.round(performance.now() - t0);

    if (!authorizedForDiagnostics) {
      return NextResponse.json(
        {
          ok: true,
          status: "healthy",
          timestamp: new Date().toISOString(),
        },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        status: "healthy",
        dbLatencyMs,
        pool: getPoolStats(),
        cache: getCacheMetrics(),
        memoryRssMb: Math.round(process.memoryUsage().rss / (1024 * 1024)),
        heapUsedMb: Math.round(process.memoryUsage().heapUsed / (1024 * 1024)),
        heapTotalMb: Math.round(process.memoryUsage().heapTotal / (1024 * 1024)),
        uptimeSec: Math.round(process.uptime()),
        timestamp: new Date().toISOString(),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      {
        ok: false,
        status: "degraded",
        dbLatencyMs: Math.round(performance.now() - t0),
        timestamp: new Date().toISOString(),
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
