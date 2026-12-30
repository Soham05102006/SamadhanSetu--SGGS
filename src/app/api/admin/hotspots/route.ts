import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import {
  getHotspotsDashboardData,
  runFullHotspotDetection,
  updateHotspotConfig,
} from "@/lib/hotspots/hotspot-engine";
import type { HotspotConfig, TimeWindowKey } from "@/lib/hotspots/hotspot-types";

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: ADMIN role required to access Recurring Hotspot Detection." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const windowParam = (searchParams.get("window") ?? "30d") as TimeWindowKey;
  const from = searchParams.get("from") ?? undefined;
  const to = searchParams.get("to") ?? undefined;
  const category = searchParams.get("category") ?? "ALL";
  const severity = searchParams.get("severity") ?? "ALL";
  const pattern = searchParams.get("pattern") ?? "ALL";
  const search = searchParams.get("search") ?? undefined;
  const sort = (searchParams.get("sort") ?? "score_desc") as
    | "score_desc"
    | "count_desc"
    | "recent_desc"
    | "recurrence_desc";
  const page = Number(searchParams.get("page") ?? 1);
  const pageSize = Number(searchParams.get("pageSize") ?? 12);

  const result = await getHotspotsDashboardData({
    session,
    window: windowParam,
    from,
    to,
    category,
    severity,
    pattern,
    search,
    sort,
    page: Number.isFinite(page) ? page : 1,
    pageSize: Number.isFinite(pageSize) ? pageSize : 12,
  });

  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.httpStatus });
  }
  return NextResponse.json(result);
}

export async function POST(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: ADMIN role required." },
      { status: 403 }
    );
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: "REFRESH" | "UPDATE_CONFIG";
    config?: Partial<HotspotConfig>;
  };

  if (body.action === "UPDATE_CONFIG" && body.config) {
    const updatedConfig = await updateHotspotConfig(session, body.config);
    const runResult = await runFullHotspotDetection({
      triggeredBy: `ADMIN_CONFIG_UPDATE:${session.userId}`,
    });
    return NextResponse.json({ ok: true, config: updatedConfig, ...runResult });
  }

  const runResult = await runFullHotspotDetection({
    triggeredBy: `ADMIN_MANUAL_REFRESH:${session.userId}`,
  });
  return NextResponse.json({ ok: true, ...runResult });
}
