import { NextResponse } from "next/server";
import { getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { recordSystemAuditEvent } from "@/lib/grievance-service";
import type { LangCode } from "@/lib/i18n";

const VALID_LANGS = new Set<LangCode>(["en", "hi", "mr"]);

export async function GET() {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (session.role !== "CITIZEN") {
    return NextResponse.json(
      { error: "Citizen profile endpoint is for citizen accounts only." },
      { status: 403 }
    );
  }

  const db = await getDb();
  const userRow = (await db
    .prepare(
      `SELECT user_id, email_demo, full_name, first_name, last_name, mobile_demo,
              assigned_region, preferred_language, verification_status, account_status,
              last_login_at, created_at
       FROM users
       WHERE user_id = ? AND role = 'CITIZEN'
       LIMIT 1`
    )
    .get(session.userId)) as Record<string, unknown> | undefined;

  if (!userRow) {
    return NextResponse.json({ error: "Citizen account not found." }, { status: 404 });
  }

  const complaintRows = (await db
    .prepare(
      `SELECT g.grievance_id, g.category_id, g.category, g.subcategory,
              g.department_id, d.department_name, g.broad_location_taluka,
              g.broad_location_locality, g.submission_date, g.resolution_date,
              g.status, g.priority, g.sla_days, g.complaint_text, g.resolution_text,
              g.updated_at,
              (SELECT ae.action FROM audit_events ae WHERE ae.grievance_id = g.grievance_id ORDER BY ae.created_at DESC LIMIT 1) as latest_action,
              (SELECT ae.actor_name FROM audit_events ae WHERE ae.grievance_id = g.grievance_id ORDER BY ae.created_at DESC LIMIT 1) as latest_actor_name,
              (SELECT ae.actor_role FROM audit_events ae WHERE ae.grievance_id = g.grievance_id ORDER BY ae.created_at DESC LIMIT 1) as latest_actor_role,
              (SELECT ae.explanation FROM audit_events ae WHERE ae.grievance_id = g.grievance_id ORDER BY ae.created_at DESC LIMIT 1) as latest_explanation,
              (SELECT ae.created_at FROM audit_events ae WHERE ae.grievance_id = g.grievance_id ORDER BY ae.created_at DESC LIMIT 1) as latest_update_at,
              (SELECT COUNT(*) FROM info_requests ir WHERE ir.grievance_id = g.grievance_id AND ir.status = 'OPEN') as open_info_requests
       FROM grievances g
       LEFT JOIN departments d ON d.department_id = g.department_id
       WHERE g.citizen_user_id = ?
       ORDER BY g.submission_date DESC, g.created_at DESC, g.grievance_id DESC`
    )
    .all(session.userId)) as Array<Record<string, unknown>>;

  const complaints = complaintRows.map((r) => ({
    grievance_id: String(r.grievance_id),
    category_id: String(r.category_id),
    category: String(r.category),
    subcategory: String(r.subcategory),
    department_id: String(r.department_id),
    department_name: r.department_name ? String(r.department_name) : String(r.department_id),
    broad_location_taluka: String(r.broad_location_taluka),
    broad_location_locality: String(r.broad_location_locality),
    submission_date: String(r.submission_date),
    resolution_date: r.resolution_date ? String(r.resolution_date) : null,
    status: String(r.status),
    priority: String(r.priority),
    sla_days: Number(r.sla_days ?? 0),
    complaint_text: String(r.complaint_text),
    resolution_text: r.resolution_text ? String(r.resolution_text) : null,
    updated_at: String(r.updated_at),
    open_info_requests: Number(r.open_info_requests ?? 0),
    latestUpdate: r.latest_explanation
      ? {
          action: String(r.latest_action ?? "UPDATED"),
          actorName: String(r.latest_actor_name ?? "System"),
          actorRole: String(r.latest_actor_role ?? "SYSTEM"),
          explanation: String(r.latest_explanation),
          createdAt: String(r.latest_update_at ?? r.updated_at),
        }
      : null,
  }));

  return NextResponse.json({
    profile: {
      userId: String(userRow.user_id),
      email: String(userRow.email_demo),
      fullName: String(userRow.full_name),
      mobile: userRow.mobile_demo ? String(userRow.mobile_demo) : "",
      taluka: userRow.assigned_region ? String(userRow.assigned_region) : "Nanded",
      preferredLanguage: (String(userRow.preferred_language || "en") as LangCode),
      verificationStatus: String(userRow.verification_status || "Pending Verification"),
      accountStatus: String(userRow.account_status || "Active"),
      lastLoginAt: userRow.last_login_at ? String(userRow.last_login_at) : null,
      createdAt: String(userRow.created_at),
    },
    complaints,
  });
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  if (!session.isAuthenticated || !session.userId) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  if (session.role !== "CITIZEN") {
    return NextResponse.json({ error: "Citizen profile access only." }, { status: 403 });
  }

  let body: {
    fullName?: string;
    mobile?: string;
    taluka?: string;
    preferredLanguage?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const fullName = String(body.fullName ?? "").trim();
  const mobileRaw = String(body.mobile ?? "").trim();
  const taluka = String(body.taluka ?? "").trim() || "Nanded";
  const langCandidate = String(body.preferredLanguage ?? "en").toLowerCase() as LangCode;
  const preferredLanguage: LangCode = VALID_LANGS.has(langCandidate) ? langCandidate : "en";

  if (fullName.length < 2 || fullName.length > 100) {
    return NextResponse.json(
      { error: "Full name must be between 2 and 100 characters." },
      { status: 400 }
    );
  }

  let normalizedMobile: string | null = null;
  if (mobileRaw) {
    const digits = mobileRaw.replace(/[\s\-()]/g, "").replace(/^\+91/, "");
    if (!/^\d{10}$/.test(digits)) {
      return NextResponse.json(
        { error: "Mobile number must be a valid 10-digit Indian mobile number." },
        { status: 400 }
      );
    }
    normalizedMobile = digits;
  }

  const parts = fullName.split(/\s+/);
  const firstName = parts[0] ?? fullName;
  const lastName = parts.slice(1).join(" ");

  const db = await getDb();
  await db.prepare(
    `UPDATE users
     SET full_name = ?, first_name = ?, last_name = ?, mobile_demo = ?, assigned_region = ?, preferred_language = ?
     WHERE user_id = ? AND role = 'CITIZEN'`
  ).run(fullName, firstName, lastName, normalizedMobile, taluka, preferredLanguage, session.userId);

  await recordSystemAuditEvent({
    module: "CITIZEN_PROFILE",
    targetId: session.userId,
    session,
    action: "CITIZEN_PROFILE_UPDATED",
    reason: `Citizen ${fullName} updated profile details`,
    details: { taluka, preferredLanguage },
  });

  return NextResponse.json({ ok: true });
}
