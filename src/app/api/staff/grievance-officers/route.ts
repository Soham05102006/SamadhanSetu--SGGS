import { NextResponse } from "next/server";
import { getEffectiveDeptScope, getSessionContext } from "@/lib/auth";
import { getDb } from "@/lib/db";
import { recordSystemAuditEvent } from "@/lib/grievance-service";
import { getCachedAsync, invalidateAllOperationalCaches } from "@/lib/server-cache";
import { rebalanceCategoryOfficerComplaints } from "@/lib/category-assignment";

function getAuthorizedDeptIds(session: Awaited<ReturnType<typeof getSessionContext>>): string[] {
  if (session.role === "ADMIN") return [];
  return getEffectiveDeptScope(session);
}

export async function GET(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "DEPT_OFFICER" && session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: Departmental Officer or Admin authorization required." },
      { status: 403 }
    );
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim().toLowerCase() || "";
  const statusFilter = searchParams.get("status")?.trim() || "ALL";
  const deptScope = getAuthorizedDeptIds(session);

  if (session.role === "DEPT_OFFICER" && deptScope.length === 0) {
    return NextResponse.json({ ok: true, officers: [], categories: [], history: [] });
  }

  const cacheKey = `dept:grievance_officers:${session.role}:${deptScope.join(",")}:${statusFilter}:${q}`;
  const payload = await getCachedAsync(cacheKey, 30_000, async () => {
    const db = await getDb();
    const [catRows, officerRows, assignRows, catStatsRows] = await Promise.all([
      (deptScope.length > 0
        ? db
            .prepare(
              `SELECT category_id, category, subcategory, responsible_department_id, responsible_department
               FROM categories
               WHERE responsible_department_id IN (${deptScope.map(() => "?").join(",")})
               ORDER BY category_id`
            )
            .all(...deptScope)
        : db
            .prepare(
              `SELECT category_id, category, subcategory, responsible_department_id, responsible_department
               FROM categories
               ORDER BY category_id`
            )
            .all()) as Promise<
        Array<{
          category_id: string;
          category: string;
          subcategory: string;
          responsible_department_id: string;
          responsible_department: string;
        }>
      >,
      db
        .prepare(
          `SELECT user_id, email_demo, full_name, role, is_active, COALESCE(account_status, 'Active') as account_status,
                  assigned_region, designation, created_at
           FROM users
           WHERE role = 'CATEGORY_OFFICER'
           ORDER BY full_name ASC`
        )
        .all() as Promise<Array<Record<string, unknown>>>,
      db
        .prepare("SELECT user_id, department_id, category_id FROM staff_assignments")
        .all() as Promise<
        Array<{ user_id: string; department_id: string | null; category_id: string | null }>
      >,
      db
        .prepare(
          `SELECT category_id,
                  COALESCE(
                    CASE WHEN EXISTS (
                      SELECT 1 FROM users au_cat WHERE au_cat.user_id = grievances.assigned_to_user_id AND au_cat.role = 'CATEGORY_OFFICER'
                    ) THEN grievances.assigned_to_user_id ELSE NULL END,
                    '__UNOWNED__'
                  ) as owner_bucket,
                  COUNT(*) as total,
                  SUM(CASE WHEN status NOT IN ('Resolved', 'Closed') AND is_quarantined = 0 THEN 1 ELSE 0 END) as open_count,
                  SUM(CASE WHEN status IN ('Resolved', 'Closed') THEN 1 ELSE 0 END) as resolved_count,
                  SUM(CASE WHEN status NOT IN ('Resolved', 'Closed') AND is_quarantined = 0 AND (EXTRACT(EPOCH FROM (NOW() - NULLIF(submission_date, '')::timestamptz)) / 86400.0) > sla_days THEN 1 ELSE 0 END) as overdue_count
           FROM grievances
           ${deptScope.length > 0 ? `WHERE department_id IN (${deptScope.map(() => "?").join(",")})` : ""}
           GROUP BY category_id, owner_bucket`
        )
        .all(...deptScope) as Promise<
        Array<{
          category_id: string;
          owner_bucket: string;
          total: number;
          open_count: number;
          resolved_count: number;
          overdue_count: number;
        }>
      >,
    ]);

    const allowedCatIds = new Set(catRows.map((c) => c.category_id));
    const statsByCat = new Map<
      string,
      Array<{ owner_bucket: string; total: number; open_count: number; resolved_count: number; overdue_count: number }>
    >();
    for (const s of catStatsRows) {
      const arr = statsByCat.get(s.category_id) ?? [];
      arr.push(s);
      statsByCat.set(s.category_id, arr);
    }

    const assignByUser = new Map<string, { deptIds: string[]; catIds: string[] }>();
    for (const a of assignRows) {
      const entry = assignByUser.get(a.user_id) ?? { deptIds: [], catIds: [] };
      if (a.department_id) entry.deptIds.push(a.department_id);
      if (a.category_id) entry.catIds.push(a.category_id);
      assignByUser.set(a.user_id, entry);
    }

    const scopedOfficers = officerRows
      .map((u) => {
        const uid = String(u.user_id);
        const assigns = assignByUser.get(uid) ?? { deptIds: [], catIds: [] };
        const matchingCats = assigns.catIds.filter((cid) => allowedCatIds.has(cid));
        const matchingDepts = assigns.deptIds.filter(
          (did) => deptScope.length === 0 || deptScope.includes(did)
        );
        return {
          user_id: uid,
          email_demo: String(u.email_demo),
          full_name: String(u.full_name),
          role: String(u.role),
          is_active: Boolean(u.is_active),
          account_status: String(u.account_status || (u.is_active ? "Active" : "Inactive")),
          assigned_region: u.assigned_region ? String(u.assigned_region) : "All Talukas",
          designation: u.designation ? String(u.designation) : "Category Grievance Officer",
          categoryIds: assigns.catIds,
          scopedCategoryIds: matchingCats,
          departmentIds: matchingDepts,
          created_at: String(u.created_at),
        };
      })
      .filter((o) => {
        if (
          session.role === "DEPT_OFFICER" &&
          o.scopedCategoryIds.length === 0 &&
          o.departmentIds.length === 0
        ) {
          return false;
        }
        if (statusFilter === "Active" && !o.is_active) return false;
        if (statusFilter === "Inactive" && o.is_active) return false;
        if (
          q &&
          !`${o.full_name} ${o.email_demo} ${o.assigned_region} ${o.scopedCategoryIds.join(" ")}`
            .toLowerCase()
            .includes(q)
        ) {
          return false;
        }
        return true;
      });

    const catMap = new Map(catRows.map((c) => [c.category_id, c]));
    const enriched = scopedOfficers.map((o) => {
      const cats = o.scopedCategoryIds.length > 0 ? o.scopedCategoryIds : o.categoryIds;
      let total = 0;
      let open = 0;
      let resolved = 0;
      let overdue = 0;
      for (const cid of new Set(cats)) {
        for (const st of statsByCat.get(cid) ?? []) {
          if (st.owner_bucket !== o.user_id && st.owner_bucket !== "__UNOWNED__") continue;
          total += Number(st.total ?? 0);
          open += Number(st.open_count ?? 0);
          resolved += Number(st.resolved_count ?? 0);
          overdue += Number(st.overdue_count ?? 0);
        }
      }

      return {
        ...o,
        categories: cats.map((cid) => catMap.get(cid)).filter(Boolean),
        workload: {
          total,
          open,
          resolved,
          overdue,
          resolutionRate: total > 0 ? Math.round((resolved / total) * 100) : 0,
        },
      };
    });

    return {
      ok: true as const,
      officers: enriched,
      categories: catRows,
    };
  });

  return NextResponse.json(payload);
}

export async function PATCH(req: Request) {
  const session = await getSessionContext();
  if (session.role !== "DEPT_OFFICER" && session.role !== "ADMIN") {
    return NextResponse.json(
      { error: "Forbidden: Departmental Officer or Admin authorization required." },
      { status: 403 }
    );
  }
  if (session.isSupervisory && session.readOnly) {
    return NextResponse.json({ error: "Read-only Admin Supervisory Mode." }, { status: 403 });
  }

  const body = (await req.json()) as {
    userId?: string;
    isActive?: boolean;
    assignedRegion?: string;
    reason?: string;
  };

  if (!body.userId) {
    return NextResponse.json({ error: "userId is required." }, { status: 400 });
  }
  if (!body.reason?.trim()) {
    return NextResponse.json({ error: "A reason is required for audit logging." }, { status: 400 });
  }

  const db = await getDb();
  const target = (await db
    .prepare("SELECT user_id, full_name, role, is_active FROM users WHERE user_id = ?")
    .get(body.userId)) as { user_id: string; full_name: string; role: string; is_active: number } | undefined;

  if (!target || target.role !== "CATEGORY_OFFICER") {
    return NextResponse.json({ error: "Grievance Officer not found." }, { status: 404 });
  }

  if (session.role === "DEPT_OFFICER") {
    const deptScope = getAuthorizedDeptIds(session);
    const match = await db
      .prepare(
        `SELECT 1 FROM staff_assignments sa
         JOIN categories c ON c.category_id = sa.category_id
         WHERE sa.user_id = ? AND c.responsible_department_id IN (${deptScope.map(() => "?").join(",")})
         LIMIT 1`
      )
      .get(body.userId, ...deptScope);
    if (!match) {
      return NextResponse.json(
        { error: "Forbidden: cannot modify Grievance Officers outside your department." },
        { status: 403 }
      );
    }
  }

  const nextActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : target.is_active;
  const nextStatus = nextActive ? "Active" : "Inactive";
  if (body.assignedRegion !== undefined) {
    await db.prepare(
      "UPDATE users SET is_active = ?, account_status = ?, assigned_region = ? WHERE user_id = ?"
    ).run(nextActive, nextStatus, body.assignedRegion.trim() || "All Talukas", body.userId);
  } else {
    await db.prepare("UPDATE users SET is_active = ?, account_status = ? WHERE user_id = ?").run(
      nextActive,
      nextStatus,
      body.userId
    );
  }

  await recordSystemAuditEvent({
    module: "DEPT_GRIEVANCE_OFFICERS",
    targetId: body.userId,
    session,
    action: "UPDATE_GRIEVANCE_OFFICER_DEPT_SCOPE",
    reason: body.reason.trim(),
    details: { isActive: Boolean(nextActive), assignedRegion: body.assignedRegion },
  });

  if (nextActive !== target.is_active) {
    const officerCatRows = (await db
      .prepare("SELECT category_id FROM staff_assignments WHERE user_id = ? AND category_id IS NOT NULL")
      .all(body.userId)) as Array<{ category_id: string }>;
    const catIds = officerCatRows.map((r) => r.category_id);
    if (catIds.length > 0) {
      await rebalanceCategoryOfficerComplaints(db, catIds);
    }
  }

  invalidateAllOperationalCaches();
  return NextResponse.json({ ok: true });
}
