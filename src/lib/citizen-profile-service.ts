import { getDb } from "./db";
import { getCachedAsync } from "./server-cache";
import type { LangCode } from "./i18n";

export interface CitizenProfilePayload {
  profile: {
    userId: string;
    email: string;
    fullName: string;
    mobile: string;
    taluka: string;
    preferredLanguage: LangCode;
    verificationStatus: string;
    accountStatus: string;
    lastLoginAt: string | null;
    createdAt: string;
  };
  complaints: Array<{
    grievance_id: string;
    category_id: string;
    category: string;
    subcategory: string;
    department_id: string;
    department_name: string;
    broad_location_taluka: string;
    broad_location_locality: string;
    submission_date: string;
    resolution_date: string | null;
    status: string;
    priority: string;
    sla_days: number;
    complaint_text: string;
    resolution_text: string | null;
    updated_at: string;
    open_info_requests: number;
    latestUpdate: {
      action: string;
      actorName: string;
      actorRole: string;
      explanation: string;
      createdAt: string;
    } | null;
  }>;
}

export async function getCitizenProfileData(
  userId: string
): Promise<CitizenProfilePayload | null> {
  return getCachedAsync(`citizen:profile:${userId}`, 25_000, async () => {
    const db = await getDb();
    const [userRow, complaintRows] = await Promise.all([
      db
        .prepare(
          `SELECT user_id, email_demo, full_name, first_name, last_name, mobile_demo,
                  assigned_region, preferred_language, verification_status, account_status,
                  last_login_at, created_at
           FROM users
           WHERE user_id = ? AND role = 'CITIZEN'
           LIMIT 1`
        )
        .get(userId) as Promise<Record<string, unknown> | undefined>,
      db
        .prepare(
          `SELECT g.grievance_id, g.category_id, g.category, g.subcategory,
                  g.department_id, d.department_name, g.broad_location_taluka,
                  g.broad_location_locality, g.submission_date, g.resolution_date,
                  g.status, g.priority, g.sla_days, g.complaint_text, g.resolution_text,
                  g.updated_at,
                  la.action as latest_action,
                  la.actor_name as latest_actor_name,
                  la.actor_role as latest_actor_role,
                  la.explanation as latest_explanation,
                  la.created_at as latest_update_at,
                  COALESCE(ir_cnt.cnt, 0) as open_info_requests
           FROM grievances g
           LEFT JOIN departments d ON d.department_id = g.department_id
           LEFT JOIN LATERAL (
             SELECT ae.action, ae.actor_name, ae.actor_role, ae.explanation, ae.created_at
             FROM audit_events ae
             WHERE ae.grievance_id = g.grievance_id
             ORDER BY ae.created_at DESC
             LIMIT 1
           ) la ON true
           LEFT JOIN LATERAL (
             SELECT COUNT(*) as cnt
             FROM info_requests ir
             WHERE ir.grievance_id = g.grievance_id AND ir.status = 'OPEN'
           ) ir_cnt ON true
           WHERE g.citizen_user_id = ?
           ORDER BY g.submission_date DESC, g.created_at DESC, g.grievance_id DESC`
        )
        .all(userId) as Promise<Array<Record<string, unknown>>>,
    ]);

    if (!userRow) return null;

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

    return {
      profile: {
        userId: String(userRow.user_id),
        email: String(userRow.email_demo),
        fullName: String(userRow.full_name),
        mobile: userRow.mobile_demo ? String(userRow.mobile_demo) : "",
        taluka: userRow.assigned_region ? String(userRow.assigned_region) : "Nanded",
        preferredLanguage: String(userRow.preferred_language || "en") as LangCode,
        verificationStatus: String(userRow.verification_status || "Pending Verification"),
        accountStatus: String(userRow.account_status || "Active"),
        lastLoginAt: userRow.last_login_at ? String(userRow.last_login_at) : null,
        createdAt: String(userRow.created_at),
      },
      complaints,
    };
  });
}
