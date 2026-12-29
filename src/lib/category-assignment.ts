import type { DbClient } from "./db";

export interface CategoryOfficerCandidate {
  userId: string;
  fullName: string;
  openInCategory: number;
  openTotal: number;
}

export interface RebalanceResult {
  categoriesChecked: number;
  updatedCount: number;
  summary: Array<{
    categoryId: string;
    updated: number;
    distribution: Record<string, number>;
  }>;
}

/**
 * Scope filter so a CATEGORY_OFFICER sees grievances in their category scope that are:
 * 1) directly assigned to them,
 * 2) unassigned (e.g. historical closed records or unowned category), or
 * 3) currently held by a non-CATEGORY_OFFICER (e.g. DEPT_OFFICER / DEPT_STAFF).
 * Cases explicitly assigned to another CATEGORY_OFFICER stay isolated to that officer.
 */
export function buildCategoryOfficerOwnershipClause(
  userId: string | null | undefined,
  alias = "g"
): { clause: string; params: string[] } {
  const col = alias ? `${alias}.assigned_to_user_id` : "assigned_to_user_id";
  if (!userId) {
    return { clause: `${col} IS NULL`, params: [] };
  }
  return {
    clause: `(${col} = ? OR ${col} IS NULL OR NOT EXISTS (SELECT 1 FROM users au_cat WHERE au_cat.user_id = ${col} AND au_cat.role = 'CATEGORY_OFFICER'))`,
    params: [userId],
  };
}

/**
 * Select active CATEGORY_OFFICER candidates for a category, preferring officers
 * not on approved leave today. Falls back to all active category officers if all are on leave.
 */
async function getEligibleCategoryOfficers(
  dbClient: DbClient,
  categoryId: string,
  todayIso: string
): Promise<Array<{ userId: string; fullName: string }>> {
  const assigned = await dbClient
    .prepare(
      `SELECT DISTINCT u.user_id, u.full_name
       FROM staff_assignments sa
       JOIN users u ON u.user_id = sa.user_id
       WHERE sa.category_id = ?
         AND u.role = 'CATEGORY_OFFICER'
         AND u.is_active = 1
       ORDER BY u.user_id ASC`
    )
    .all<{ user_id: string; full_name: string }>(categoryId);

  if (assigned.length === 0) return [];

  const leaveRows = await dbClient
    .prepare(
      `SELECT officer_user_id
       FROM officer_leave_requests
       WHERE status = 'Approved' AND start_date <= ? AND end_date >= ?`
    )
    .all<{ officer_user_id: string }>(todayIso, todayIso);
  const onLeave = new Set(leaveRows.map((r) => r.officer_user_id));

  const available = assigned.filter((o) => !onLeave.has(o.user_id));
  const chosen = available.length > 0 ? available : assigned;
  return chosen.map((o) => ({ userId: o.user_id, fullName: o.full_name }));
}

/**
 * Pick the active available CATEGORY_OFFICER with the fewest open complaints
 * in the target category (using total open queue load then user_id to break ties).
 */
export async function pickBalancedCategoryOfficer(
  dbClient: DbClient,
  categoryId: string
): Promise<{ userId: string; fullName: string } | null> {
  const todayIso = new Date().toISOString().slice(0, 10);
  const candidates = await getEligibleCategoryOfficers(dbClient, categoryId, todayIso);
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0];

  // Serialize concurrent intake assignments for the same shared category within the caller's transaction
  await dbClient
    .prepare("SELECT pg_advisory_xact_lock(hashtext(?::text)::bigint)")
    .get(`cat_assign:${categoryId}`);

  const placeholders = candidates.map(() => "?").join(",");
  const ids = candidates.map((c) => c.userId);

  const countRows = await dbClient
    .prepare(
      `SELECT assigned_to_user_id as user_id,
              SUM(CASE WHEN category_id = ? THEN 1 ELSE 0 END) as cat_open,
              COUNT(*) as total_open
       FROM grievances
       WHERE assigned_to_user_id IN (${placeholders})
         AND is_quarantined = 0
         AND status NOT IN ('Resolved', 'Closed')
       GROUP BY assigned_to_user_id`
    )
    .all<{ user_id: string; cat_open: number | string; total_open: number | string }>(
      categoryId,
      ...ids
    );

  const counts = new Map<string, { catOpen: number; totalOpen: number }>();
  for (const r of countRows) {
    counts.set(r.user_id, {
      catOpen: Number(r.cat_open ?? 0),
      totalOpen: Number(r.total_open ?? 0),
    });
  }

  const ranked: CategoryOfficerCandidate[] = candidates.map((c) => {
    const stat = counts.get(c.userId);
    return {
      userId: c.userId,
      fullName: c.fullName,
      openInCategory: stat?.catOpen ?? 0,
      openTotal: stat?.totalOpen ?? 0,
    };
  });

  ranked.sort((a, b) => {
    if (a.openInCategory !== b.openInCategory) return a.openInCategory - b.openInCategory;
    if (a.openTotal !== b.openTotal) return a.openTotal - b.openTotal;
    return a.userId.localeCompare(b.userId);
  });

  return { userId: ranked[0].userId, fullName: ranked[0].fullName };
}

/**
 * Rebalance open, unquarantined complaints evenly across active available CATEGORY_OFFICERs
 * for each category (preserving non-CATEGORY_OFFICER explicit assignments such as DEPT_OFFICER).
 * Uses minimal movement: keeps existing balanced assignments and reassigns only unassigned,
 * ineligible (inactive / removed / on-leave), or surplus cases.
 */
export async function rebalanceCategoryOfficerComplaints(
  dbClient: DbClient,
  categoryIds?: string[]
): Promise<RebalanceResult> {
  const todayIso = new Date().toISOString().slice(0, 10);
  const nowIso = new Date().toISOString();

  let targetCategories: string[];
  if (categoryIds && categoryIds.length > 0) {
    targetCategories = Array.from(new Set(categoryIds.map((c) => c.trim()).filter(Boolean))).sort();
  } else {
    const catRows = await dbClient
      .prepare(
        `SELECT DISTINCT category_id FROM (
           SELECT category_id FROM staff_assignments WHERE category_id IS NOT NULL
           UNION
           SELECT category_id FROM grievances WHERE is_quarantined = 0 AND status NOT IN ('Resolved', 'Closed')
         ) t
         ORDER BY category_id ASC`
      )
      .all<{ category_id: string }>();
    targetCategories = catRows.map((r) => r.category_id);
  }

  const allCatOfficers = await dbClient
    .prepare("SELECT user_id, full_name, is_active FROM users WHERE role = 'CATEGORY_OFFICER'")
    .all<{ user_id: string; full_name: string; is_active: number }>();
  const categoryOfficerIdSet = new Set(allCatOfficers.map((u) => u.user_id));

  const catAssignRows = await dbClient
    .prepare(
      `SELECT sa.category_id, u.user_id, u.full_name
       FROM staff_assignments sa
       JOIN users u ON u.user_id = sa.user_id
       WHERE sa.category_id IS NOT NULL
         AND u.role = 'CATEGORY_OFFICER'
         AND u.is_active = 1
       ORDER BY sa.category_id ASC, u.user_id ASC`
    )
    .all<{ category_id: string; user_id: string; full_name: string }>();

  const leaveRows = await dbClient
    .prepare(
      `SELECT officer_user_id
       FROM officer_leave_requests
       WHERE status = 'Approved' AND start_date <= ? AND end_date >= ?`
    )
    .all<{ officer_user_id: string }>(todayIso, todayIso);
  const onLeaveSet = new Set(leaveRows.map((r) => r.officer_user_id));

  const assignMap = new Map<string, Array<{ userId: string; fullName: string }>>();
  for (const row of catAssignRows) {
    const list = assignMap.get(row.category_id) ?? [];
    list.push({ userId: row.user_id, fullName: row.full_name });
    assignMap.set(row.category_id, list);
  }

  // Track global open counts per CATEGORY_OFFICER for deterministic tie-breaking across categories
  const globalLoadRows = await dbClient
    .prepare(
      `SELECT assigned_to_user_id as user_id, COUNT(*) as cnt
       FROM grievances
       WHERE assigned_to_user_id IS NOT NULL
         AND is_quarantined = 0
         AND status NOT IN ('Resolved', 'Closed')
       GROUP BY assigned_to_user_id`
    )
    .all<{ user_id: string; cnt: number | string }>();
  const globalOpenLoad = new Map<string, number>();
  for (const r of globalLoadRows) {
    globalOpenLoad.set(r.user_id, Number(r.cnt ?? 0));
  }

  const updateStmt = dbClient.prepare(
    "UPDATE grievances SET assigned_to_user_id = ?, updated_at = ? WHERE grievance_id = ?"
  );

  let updatedCount = 0;
  const summary: RebalanceResult["summary"] = [];

  for (const catId of targetCategories) {
    await dbClient
      .prepare("SELECT pg_advisory_xact_lock(hashtext(?::text)::bigint)")
      .get(`cat_assign:${catId}`);

    const assigned = assignMap.get(catId) ?? [];
    const available = assigned.filter((o) => !onLeaveSet.has(o.userId));
    const eligible = available.length > 0 ? available : assigned;

    const openRows = await dbClient
      .prepare(
        `SELECT grievance_id, assigned_to_user_id
         FROM grievances
         WHERE category_id = ?
           AND is_quarantined = 0
           AND status NOT IN ('Resolved', 'Closed')
         ORDER BY submission_date ASC, grievance_id ASC`
      )
      .all<{ grievance_id: string; assigned_to_user_id: string | null }>(catId);

    // Only rebalance cases that are unassigned OR currently assigned to a CATEGORY_OFFICER.
    // Preserve explicit manual assignments to DEPT_OFFICER / DEPT_STAFF.
    const managedRows = openRows.filter(
      (r) => !r.assigned_to_user_id || categoryOfficerIdSet.has(r.assigned_to_user_id)
    );

    if (eligible.length === 0) {
      let cleared = 0;
      for (const r of managedRows) {
        if (r.assigned_to_user_id && categoryOfficerIdSet.has(r.assigned_to_user_id)) {
          await updateStmt.run(null, nowIso, r.grievance_id);
          globalOpenLoad.set(
            r.assigned_to_user_id,
            Math.max(0, (globalOpenLoad.get(r.assigned_to_user_id) ?? 1) - 1)
          );
          cleared += 1;
          updatedCount += 1;
        }
      }
      if (cleared > 0) {
        summary.push({ categoryId: catId, updated: cleared, distribution: {} });
      }
      continue;
    }

    const eligibleIds = eligible.map((o) => o.userId);
    const eligibleSet = new Set(eligibleIds);
    const k = eligibleIds.length;
    const totalManaged = managedRows.length;
    const baseQuota = Math.floor(totalManaged / k);
    const remainder = totalManaged % k;

    // Assign exact per-officer quotas so distribution differs by at most 1 (e.g. 7 and 6 for 13 cases).
    // Officers with lower global open load receive the +1 remainder slots first.
    const quotaOrder = [...eligibleIds].sort((a, b) => {
      const la = globalOpenLoad.get(a) ?? 0;
      const lb = globalOpenLoad.get(b) ?? 0;
      if (la !== lb) return la - lb;
      return a.localeCompare(b);
    });
    const maxQuota = new Map<string, number>();
    quotaOrder.forEach((uid, idx) => {
      maxQuota.set(uid, baseQuota + (idx < remainder ? 1 : 0));
    });

    const keptByOfficer = new Map<string, string[]>();
    for (const uid of eligibleIds) keptByOfficer.set(uid, []);

    const needsAssignment: Array<{ grievanceId: string; prevOwner: string | null }> = [];
    for (const r of managedRows) {
      const owner = r.assigned_to_user_id;
      if (owner && eligibleSet.has(owner)) {
        const list = keptByOfficer.get(owner)!;
        if (list.length < (maxQuota.get(owner) ?? baseQuota)) {
          list.push(r.grievance_id);
          continue;
        }
      }
      needsAssignment.push({ grievanceId: r.grievance_id, prevOwner: owner });
    }

    let catUpdated = 0;
    for (const item of needsAssignment) {
      // Pick eligible officer currently below their target quota with fewest cases in this category
      const candidates = eligibleIds.filter(
        (uid) => keptByOfficer.get(uid)!.length < (maxQuota.get(uid) ?? baseQuota)
      );
      candidates.sort((a, b) => {
        const ca = keptByOfficer.get(a)!.length;
        const cb = keptByOfficer.get(b)!.length;
        if (ca !== cb) return ca - cb;
        const ga = globalOpenLoad.get(a) ?? 0;
        const gb = globalOpenLoad.get(b) ?? 0;
        if (ga !== gb) return ga - gb;
        return a.localeCompare(b);
      });
      const chosen = candidates[0];
      keptByOfficer.get(chosen)!.push(item.grievanceId);

      if (item.prevOwner !== chosen) {
        await updateStmt.run(chosen, nowIso, item.grievanceId);
        if (item.prevOwner) {
          globalOpenLoad.set(
            item.prevOwner,
            Math.max(0, (globalOpenLoad.get(item.prevOwner) ?? 1) - 1)
          );
        }
        globalOpenLoad.set(chosen, (globalOpenLoad.get(chosen) ?? 0) + 1);
        catUpdated += 1;
        updatedCount += 1;
      }
    }

    const distribution: Record<string, number> = {};
    for (const uid of eligibleIds) {
      distribution[uid] = keptByOfficer.get(uid)!.length;
    }
    if (catUpdated > 0 || eligibleIds.length > 1) {
      summary.push({ categoryId: catId, updated: catUpdated, distribution });
    }
  }

  return {
    categoriesChecked: targetCategories.length,
    updatedCount,
    summary,
  };
}
