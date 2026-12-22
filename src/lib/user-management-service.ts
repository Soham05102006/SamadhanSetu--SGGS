import crypto from "node:crypto";
import { getDb } from "./db";
import { recordSystemAuditEvent } from "./grievance-service";
import type { SessionContext } from "./types";

function maskMobile(raw: unknown): string {
  const s = String(raw ?? "").trim();
  if (!s) return "Not provided";
  if (s.length <= 4) return "****";
  return `${"*".repeat(s.length - 4)}${s.slice(-4)}`;
}

function parseCitizenRegion(
  assignedRegion: unknown,
  fallbackTaluka: unknown
): { district: string; taluka: string } {
  const raw = String(assignedRegion ?? "").trim();
  const fbTaluka = String(fallbackTaluka ?? "").trim();
  if (raw.includes("/")) {
    const [d, t] = raw.split("/").map((s) => s.trim());
    return {
      district: d || "Nanded",
      taluka: t || fbTaluka || "Not specified",
    };
  }
  if (raw) {
    if (raw.toLowerCase() === "nanded") {
      return { district: "Nanded", taluka: fbTaluka || "Not specified" };
    }
    return { district: "Nanded", taluka: raw };
  }
  if (fbTaluka && fbTaluka !== "Unspecified") {
    return { district: "Nanded", taluka: fbTaluka };
  }
  return { district: "Not specified", taluka: "Not specified" };
}

export async function getCitizenOverviewStats(session: SessionContext) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const today = new Date().toISOString().slice(0, 10);
  const row = await db
    .prepare(
      `SELECT
         COUNT(*) as total_citizens,
         SUM(CASE WHEN verification_status = 'Verified' THEN 1 ELSE 0 END) as verified_citizens,
         SUM(CASE WHEN verification_status IN ('Pending Verification', 'Additional Information Required') THEN 1 ELSE 0 END) as pending_verification,
         SUM(CASE WHEN account_status IN ('Suspended', 'Disabled') THEN 1 ELSE 0 END) as suspended_citizens,
         SUM(CASE WHEN account_status = 'Active' AND is_active = 1 THEN 1 ELSE 0 END) as active_citizens,
         SUM(CASE WHEN is_flagged = 1 THEN 1 ELSE 0 END) as flagged_accounts,
         SUM(CASE WHEN substr(created_at, 1, 10) = ? THEN 1 ELSE 0 END) as new_today
       FROM users
       WHERE role = 'CITIZEN'`
    )
    .get<Record<string, number | null>>(today);

  const recentVerifications = await db
    .prepare(
      `SELECT uv.verification_id, uv.user_id, u.full_name, uv.decision, uv.reason, uv.reviewed_by_name, uv.created_at
       FROM user_verifications uv
       JOIN users u ON uv.user_id = u.user_id
       ORDER BY uv.created_at DESC
       LIMIT 5`
    )
    .all<Record<string, unknown>>();

  const recentSuspensions = await db
    .prepare(
      `SELECT us.suspension_id, us.user_id, u.full_name, us.action, us.suspension_type, us.reason, us.created_at
       FROM user_suspensions us
       JOIN users u ON us.user_id = u.user_id
       ORDER BY us.created_at DESC
       LIMIT 5`
    )
    .all<Record<string, unknown>>();

  return {
    ok: true as const,
    stats: {
      totalCitizens: Number(row?.total_citizens ?? 0),
      verifiedCitizens: Number(row?.verified_citizens ?? 0),
      pendingVerification: Number(row?.pending_verification ?? 0),
      suspendedCitizens: Number(row?.suspended_citizens ?? 0),
      activeCitizens: Number(row?.active_citizens ?? 0),
      flaggedAccounts: Number(row?.flagged_accounts ?? 0),
      newRegistrationsToday: Number(row?.new_today ?? 0),
    },
    recentVerifications,
    recentSuspensions,
  };
}

export async function listCitizens(
  session: SessionContext,
  opts?: {
    filter?: string;
    verificationStatus?: string;
    accountStatus?: string;
    district?: string;
    taluka?: string;
    datePreset?: string;
    dateFrom?: string;
    dateTo?: string;
    flaggedOnly?: boolean;
    q?: string;
    sortBy?: string;
    sortDir?: string;
    ids?: string[];
    page?: number;
    pageSize?: number;
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const conds: string[] = ["u.role = 'CITIZEN'"];
  const params: (string | number)[] = [];

  if (opts?.filter && opts.filter !== "ALL") {
    if (opts.filter === "Suspended" || opts.filter === "Blocked") {
      conds.push("u.account_status IN ('Suspended', 'Disabled')");
    } else if (opts.filter === "Flagged") {
      conds.push("u.is_flagged = 1");
    } else {
      conds.push("u.verification_status = ?");
      params.push(opts.filter);
    }
  }

  if (opts?.verificationStatus && opts.verificationStatus !== "ALL") {
    conds.push("u.verification_status = ?");
    params.push(opts.verificationStatus);
  }
  if (opts?.accountStatus && opts.accountStatus !== "ALL") {
    if (opts.accountStatus === "Suspended" || opts.accountStatus === "Blocked") {
      conds.push("u.account_status IN ('Suspended', 'Disabled')");
    } else if (opts.accountStatus === "Inactive") {
      conds.push("(u.is_active = 0 OR u.account_status = 'Inactive')");
    } else if (opts.accountStatus === "Active") {
      conds.push("u.account_status = 'Active' AND u.is_active = 1");
    } else {
      conds.push("u.account_status = ?");
      params.push(opts.accountStatus);
    }
  }
  if (opts?.flaggedOnly) {
    conds.push("u.is_flagged = 1");
  }
  if (opts?.ids && opts.ids.length > 0) {
    conds.push(`u.user_id IN (${opts.ids.map(() => "?").join(",")})`);
    params.push(...opts.ids);
  }

  if (opts?.datePreset && opts.datePreset !== "ALL") {
    const now = new Date();
    if (opts.datePreset === "TODAY") {
      conds.push("substr(u.created_at, 1, 10) = ?");
      params.push(now.toISOString().slice(0, 10));
    } else if (opts.datePreset === "LAST_7_DAYS") {
      const from = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);
      conds.push("substr(u.created_at, 1, 10) >= ?");
      params.push(from);
    } else if (opts.datePreset === "LAST_30_DAYS") {
      const from = new Date(now.getTime() - 30 * 86400000).toISOString().slice(0, 10);
      conds.push("substr(u.created_at, 1, 10) >= ?");
      params.push(from);
    }
  }
  if (opts?.dateFrom) {
    conds.push("substr(u.created_at, 1, 10) >= ?");
    params.push(opts.dateFrom);
  }
  if (opts?.dateTo) {
    conds.push("substr(u.created_at, 1, 10) <= ?");
    params.push(opts.dateTo);
  }

  if (opts?.q?.trim()) {
    const term = `%${opts.q.trim().toLowerCase()}%`;
    conds.push(
      `(LOWER(u.user_id) LIKE ? OR LOWER(u.full_name) LIKE ? OR LOWER(u.email_demo) LIKE ? OR LOWER(COALESCE(u.mobile_demo, '')) LIKE ? OR LOWER(COALESCE(u.assigned_region, '')) LIKE ? OR EXISTS (SELECT 1 FROM grievances gq WHERE gq.citizen_user_id = u.user_id AND LOWER(COALESCE(gq.broad_location_taluka, '')) LIKE ?))`
    );
    params.push(term, term, term, term, term, term);
  }

  const where = `WHERE ${conds.join(" AND ")}`;

  const rawRows = await db
    .prepare(
      `SELECT u.user_id, u.full_name, u.email_demo, u.mobile_demo, u.assigned_region,
              u.verification_status, u.account_status, u.is_flagged, u.flag_reason,
              u.is_active, u.last_login_at, u.created_at,
              COUNT(g.grievance_id) as total_complaints,
              SUM(CASE WHEN g.is_quarantined = 1 THEN 1 ELSE 0 END) as flagged_complaints,
              MAX(CASE WHEN g.broad_location_taluka IS NOT NULL AND g.broad_location_taluka != 'Unspecified' THEN g.broad_location_taluka END) as latest_taluka
       FROM users u
       LEFT JOIN grievances g ON u.user_id = g.citizen_user_id
       ${where}
       GROUP BY u.user_id`
    )
    .all<Record<string, unknown>>(...params);

  const allMapped = rawRows.map((r) => {
    const region = parseCitizenRegion(r.assigned_region, r.latest_taluka);
    const isActive = Boolean(r.is_active);
    const rawStatus = String(r.account_status ?? "Active");
    const displayStatus =
      rawStatus === "Suspended" || rawStatus === "Disabled"
        ? "Blocked"
        : !isActive
          ? "Inactive"
          : "Active";

    return {
      user_id: String(r.user_id),
      full_name: String(r.full_name),
      email_demo: String(r.email_demo),
      mobile_masked: maskMobile(r.mobile_demo),
      district: region.district,
      taluka: region.taluka,
      verification_status: String(r.verification_status ?? "Pending Verification"),
      account_status: rawStatus,
      display_status: displayStatus,
      is_flagged: Boolean(r.is_flagged),
      flag_reason: r.flag_reason ? String(r.flag_reason) : null,
      is_active: isActive,
      last_login_at: r.last_login_at ? String(r.last_login_at) : null,
      created_at: String(r.created_at),
      total_complaints: Number(r.total_complaints ?? 0),
      flagged_complaints: Number(r.flagged_complaints ?? 0),
    };
  });

  // Dynamic District -> Taluka options from real DB records
  const districtSet = new Set<string>();
  const talukasByDistrict: Record<string, string[]> = {};
  const addRegionOption = (d: string, t: string) => {
    if (!d || d === "Not specified") return;
    districtSet.add(d);
    if (!talukasByDistrict[d]) talukasByDistrict[d] = [];
    if (t && t !== "Not specified" && !talukasByDistrict[d].includes(t)) {
      talukasByDistrict[d].push(t);
    }
  };
  for (const item of allMapped) addRegionOption(item.district, item.taluka);
  const dbTalukas = await db
    .prepare(
      "SELECT DISTINCT broad_location_taluka FROM grievances WHERE broad_location_taluka IS NOT NULL AND broad_location_taluka != 'Unspecified' ORDER BY broad_location_taluka ASC"
    )
    .all<{ broad_location_taluka: string }>();
  for (const t of dbTalukas) addRegionOption("Nanded", t.broad_location_taluka);
  for (const d of Object.keys(talukasByDistrict)) talukasByDistrict[d].sort();

  const filtered = allMapped.filter((item) => {
    if (opts?.district && opts.district !== "ALL" && item.district !== opts.district) return false;
    if (opts?.taluka && opts.taluka !== "ALL" && item.taluka !== opts.taluka) return false;
    return true;
  });

  const sortBy = opts?.sortBy ?? "created_at";
  const sortDir = opts?.sortDir === "asc" ? 1 : -1;
  filtered.sort((a, b) => {
    let cmp = 0;
    if (sortBy === "user_id") cmp = a.user_id.localeCompare(b.user_id);
    else if (sortBy === "full_name") cmp = a.full_name.localeCompare(b.full_name);
    else if (sortBy === "email_demo") cmp = a.email_demo.localeCompare(b.email_demo);
    else if (sortBy === "district") cmp = a.district.localeCompare(b.district);
    else if (sortBy === "taluka") cmp = a.taluka.localeCompare(b.taluka);
    else if (sortBy === "account_status") cmp = a.display_status.localeCompare(b.display_status);
    else if (sortBy === "total_complaints") cmp = a.total_complaints - b.total_complaints;
    else cmp = a.created_at.localeCompare(b.created_at);
    return cmp * sortDir;
  });

  const total = filtered.length;
  const page = Math.max(1, opts?.page ?? 1);
  const pageSize = Math.min(100, Math.max(1, opts?.pageSize ?? 10));
  const offset = (page - 1) * pageSize;
  const items = filtered.slice(offset, offset + pageSize);

  return {
    ok: true as const,
    items,
    total,
    page,
    pageSize,
    districtOptions: Array.from(districtSet).sort(),
    talukasByDistrict,
  };
}

export async function getCitizenProfile(session: SessionContext, userId: string) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const u = await db
    .prepare("SELECT * FROM users WHERE user_id = ? AND role = 'CITIZEN'")
    .get<Record<string, unknown>>(userId);
  if (!u) {
    return { ok: false as const, error: "Citizen account not found.", httpStatus: 404 as const };
  }

  const counts = await db
    .prepare(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) as resolved,
         SUM(CASE WHEN status NOT IN ('Resolved', 'Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) as pending,
         SUM(CASE WHEN status = 'Disputed' THEN 1 ELSE 0 END) as disputed,
         SUM(CASE WHEN is_quarantined = 1 THEN 1 ELSE 0 END) as flagged
       FROM grievances
       WHERE citizen_user_id = ?`
    )
    .get<Record<string, number | null>>(userId);

  const complaints = await db
    .prepare(
      `SELECT grievance_id, subcategory, department_id, status, priority, is_quarantined, submission_date, broad_location_taluka, broad_location_locality, sensitive, identity_hiding
       FROM grievances
       WHERE citizen_user_id = ?
       ORDER BY submission_date DESC
       LIMIT 20`
    )
    .all<Record<string, unknown>>(userId);

  const latestWithTaluka = complaints.find(
    (c) => c.broad_location_taluka && String(c.broad_location_taluka) !== "Unspecified"
  );
  const region = parseCitizenRegion(u.assigned_region, latestWithTaluka?.broad_location_taluka);
  const locality = latestWithTaluka
    ? Boolean(latestWithTaluka.sensitive) || Boolean(latestWithTaluka.identity_hiding)
      ? "Protected Locality"
      : String(latestWithTaluka.broad_location_locality ?? "Not specified")
    : "Not specified";

  const verifications = await db
    .prepare("SELECT * FROM user_verifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 20")
    .all<Record<string, unknown>>(userId);

  const suspensions = await db
    .prepare("SELECT * FROM user_suspensions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20")
    .all<Record<string, unknown>>(userId);

  const flags = await db
    .prepare("SELECT * FROM user_flags WHERE user_id = ? ORDER BY created_at DESC LIMIT 20")
    .all<Record<string, unknown>>(userId);

  const rawStatus = String(u.account_status ?? "Active");
  const isActive = Boolean(u.is_active);
  const displayStatus =
    rawStatus === "Suspended" || rawStatus === "Disabled"
      ? "Blocked"
      : !isActive
        ? "Inactive"
        : "Active";

  return {
    ok: true as const,
    citizen: {
      user_id: String(u.user_id),
      full_name: String(u.full_name),
      email_demo: String(u.email_demo),
      mobile_masked: maskMobile(u.mobile_demo),
      district: region.district,
      taluka: region.taluka,
      locality,
      verification_status: String(u.verification_status ?? "Pending Verification"),
      account_status: rawStatus,
      display_status: displayStatus,
      is_flagged: Boolean(u.is_flagged),
      flag_reason: u.flag_reason ? String(u.flag_reason) : null,
      is_active: isActive,
      last_login_at: u.last_login_at ? String(u.last_login_at) : null,
      created_at: String(u.created_at),
      verification_note: "Synthetic demo verification (no Aadhaar or live KYC document storage).",
    },
    complaintStats: {
      total: Number(counts?.total ?? 0),
      resolved: Number(counts?.resolved ?? 0),
      pending: Number(counts?.pending ?? 0),
      disputed: Number(counts?.disputed ?? 0),
      flagged: Number(counts?.flagged ?? 0),
    },
    complaints,
    verifications,
    suspensions,
    flags,
  };
}

export async function updateCitizenProfile(
  session: SessionContext,
  userId: string,
  input: {
    fullName?: string;
    email?: string;
    district?: string;
    taluka?: string;
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const fullName = String(input.fullName ?? "").trim();
  const email = String(input.email ?? "").trim();
  if (!fullName || !email || !email.includes("@")) {
    return { ok: false as const, error: "Valid full name and email are required.", httpStatus: 400 as const };
  }

  const db = await getDb();
  const existing = await db
    .prepare("SELECT user_id FROM users WHERE user_id = ? AND role = 'CITIZEN'")
    .get(userId);
  if (!existing) {
    return { ok: false as const, error: "Citizen account not found.", httpStatus: 404 as const };
  }

  const district = String(input.district ?? "").trim();
  const taluka = String(input.taluka ?? "").trim();
  const assignedRegion =
    district && taluka && district !== "Not specified" && taluka !== "Not specified"
      ? `${district} / ${taluka}`
      : taluka && taluka !== "Not specified"
        ? taluka
        : district && district !== "Not specified"
          ? district
          : null;

  await db.prepare("UPDATE users SET full_name = ?, email_demo = ?, assigned_region = ? WHERE user_id = ?").run(
    fullName,
    email,
    assignedRegion,
    userId
  );

  await recordSystemAuditEvent({
    module: "USER_DIRECTORY",
    targetId: userId,
    session,
    action: "CITIZEN_PROFILE_UPDATED",
    reason: "Admin updated citizen directory profile",
    details: { fullName, email, assignedRegion },
  });

  return getCitizenProfile(session, userId);
}

export async function moderateCitizenVerification(
  session: SessionContext,
  userId: string,
  input: {
    decision: "Verified" | "Rejected" | "Additional Information Required";
    reason?: string;
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const allowed = new Set(["Verified", "Rejected", "Additional Information Required"]);
  if (!allowed.has(input.decision)) {
    return { ok: false as const, error: "Invalid verification decision.", httpStatus: 400 as const };
  }
  const reason = (input.reason ?? "").trim();
  if (input.decision !== "Verified" && !reason) {
    return { ok: false as const, error: "A reason is required when rejecting or requesting info.", httpStatus: 400 as const };
  }

  const db = await getDb();
  const u = await db.prepare("SELECT user_id, full_name FROM users WHERE user_id = ? AND role = 'CITIZEN'").get(userId);
  if (!u) {
    return { ok: false as const, error: "Citizen account not found.", httpStatus: 404 as const };
  }

  const now = new Date().toISOString();
  const verificationId = `VER-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

  await db.prepare("UPDATE users SET verification_status = ? WHERE user_id = ?").run(input.decision, userId);
  await db.prepare(
    `INSERT INTO user_verifications (verification_id, user_id, decision, reason, reviewed_by_user_id, reviewed_by_name, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(verificationId, userId, input.decision, reason || "Verified by Admin (Demo)", session.userId ?? "ADMIN", session.actorName, now);

  await recordSystemAuditEvent({
    module: "USER_VERIFICATION",
    targetId: userId,
    session,
    action: `VERIFICATION_${input.decision.toUpperCase().replace(/\s+/g, "_")}`,
    reason: reason || `Marked ${input.decision}`,
    details: { verificationId, decision: input.decision },
  });

  return getCitizenProfile(session, userId);
}

export async function moderateCitizenAccount(
  session: SessionContext,
  userId: string,
  input: {
    action: "FLAG" | "CLEAR_FLAG" | "WARN" | "SUSPEND" | "REINSTATE" | "DISABLE";
    reason: string;
    suspensionType?: "Temporary" | "Indefinite" | "Permanent";
    durationDays?: number;
    evidenceIds?: string[];
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const reason = (input.reason ?? "").trim();
  if (!reason) {
    return { ok: false as const, error: "A mandatory reason is required for account moderation.", httpStatus: 400 as const };
  }

  const db = await getDb();
  const u = await db.prepare("SELECT user_id, full_name FROM users WHERE user_id = ? AND role = 'CITIZEN'").get(userId);
  if (!u) {
    return { ok: false as const, error: "Citizen account not found.", httpStatus: 404 as const };
  }

  const now = new Date().toISOString();

  if (input.action === "FLAG" || input.action === "WARN" || input.action === "CLEAR_FLAG") {
    const isFlagged = input.action === "FLAG" ? 1 : input.action === "CLEAR_FLAG" ? 0 : undefined;
    if (isFlagged !== undefined) {
      await db.prepare("UPDATE users SET is_flagged = ?, flag_reason = ? WHERE user_id = ?").run(
        isFlagged,
        isFlagged ? reason : null,
        userId
      );
    }
    await db.prepare(
      `INSERT INTO user_flags (flag_id, user_id, flag_type, reason, acted_by_user_id, acted_by_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `FLG-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      userId,
      input.action,
      reason,
      session.userId ?? "ADMIN",
      session.actorName,
      now
    );
  } else if (input.action === "SUSPEND" || input.action === "DISABLE") {
    const nextStatus = input.action === "DISABLE" ? "Disabled" : "Suspended";
    const suspType = input.action === "DISABLE" ? "Permanent" : (input.suspensionType ?? "Temporary");
    await db.prepare("UPDATE users SET account_status = ?, is_active = 0 WHERE user_id = ?").run(nextStatus, userId);
    await db.prepare(
      `INSERT INTO user_suspensions (
        suspension_id, user_id, action, suspension_type, duration_days, reason, evidence_ids_json, acted_by_user_id, acted_by_name, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      `SUS-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      userId,
      input.action,
      suspType,
      input.durationDays ?? null,
      reason,
      JSON.stringify(input.evidenceIds ?? []),
      session.userId ?? "ADMIN",
      session.actorName,
      now
    );
  } else if (input.action === "REINSTATE") {
    await db.prepare("UPDATE users SET account_status = 'Active', is_active = 1, is_flagged = 0, flag_reason = NULL WHERE user_id = ?").run(userId);
    await db.prepare(
      `INSERT INTO user_suspensions (
        suspension_id, user_id, action, suspension_type, duration_days, reason, evidence_ids_json, acted_by_user_id, acted_by_name, created_at
      ) VALUES (?, ?, 'REINSTATE', 'Reinstated', NULL, ?, '[]', ?, ?, ?)`
    ).run(
      `SUS-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
      userId,
      reason,
      session.userId ?? "ADMIN",
      session.actorName,
      now
    );
  }

  await recordSystemAuditEvent({
    module: "USER_MODERATION",
    targetId: userId,
    session,
    action: `CITIZEN_${input.action}`,
    reason,
    details: { suspensionType: input.suspensionType, durationDays: input.durationDays },
  });

  return getCitizenProfile(session, userId);
}
