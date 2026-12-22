import { getDb } from "./db";
import { recordSystemAuditEvent } from "./grievance-service";
import { invalidateReferenceCaches } from "./server-cache";
import type { PriorityLevel, SessionContext, SlaEscalationRuleRecord } from "./types";

export async function listDepartmentsWithStats(session: SessionContext) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const rows = await db
    .prepare(
      `SELECT d.*,
              (SELECT COUNT(*) FROM categories c WHERE c.responsible_department_id = d.department_id) as category_count,
              (SELECT COUNT(*) FROM staff_assignments sa WHERE sa.department_id = d.department_id) as staff_count,
              (SELECT COUNT(*) FROM grievances g WHERE g.department_id = d.department_id) as grievance_count,
              (SELECT COUNT(*) FROM grievances g WHERE g.department_id = d.department_id AND g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0) as open_count,
              (SELECT COUNT(*) FROM incidents i WHERE i.department_id = d.department_id) as incident_count
       FROM departments d
       ORDER BY d.department_id ASC`
    )
    .all<Record<string, unknown>>();

  return {
    ok: true as const,
    departments: rows.map((r) => ({
      department_id: String(r.department_id),
      department_name: String(r.department_name),
      service_scope: String(r.service_scope),
      jurisdiction_type: String(r.jurisdiction_type),
      jurisdiction_mapping: String(r.jurisdiction_mapping),
      contact_email_demo: String(r.contact_email_demo),
      contact_channel: String(r.contact_channel),
      mock_webhook_id: String(r.mock_webhook_id),
      is_real_contact: Boolean(r.is_real_contact),
      notes: String(r.notes),
      assignment_rule: String(r.assignment_rule ?? "LOAD_BALANCED"),
      escalation_hours: Number(r.escalation_hours ?? 24),
      categoryCount: Number(r.category_count ?? 0),
      staffCount: Number(r.staff_count ?? 0),
      grievanceCount: Number(r.grievance_count ?? 0),
      openCount: Number(r.open_count ?? 0),
      incidentCount: Number(r.incident_count ?? 0),
    })),
  };
}

export async function createDepartment(
  session: SessionContext,
  input: {
    department_id: string;
    department_name: string;
    service_scope: string;
    jurisdiction_type?: string;
    jurisdiction_mapping?: string;
    contact_email_demo?: string;
    contact_channel?: string;
    assignment_rule?: string;
    escalation_hours?: number;
    notes?: string;
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const deptId = input.department_id.trim().toUpperCase();
  const deptName = input.department_name.trim();
  const scope = input.service_scope.trim();
  if (!deptId || !deptName || !scope) {
    return { ok: false as const, error: "department_id, department_name, and service_scope are required.", httpStatus: 400 as const };
  }

  const db = await getDb();
  const exists = await db.prepare("SELECT department_id FROM departments WHERE department_id = ?").get(deptId);
  if (exists) {
    return { ok: false as const, error: `Department ${deptId} already exists.`, httpStatus: 409 as const };
  }

  await db.prepare(
    `INSERT INTO departments (
      department_id, department_name, service_scope, jurisdiction_type,
      jurisdiction_mapping, contact_email_demo, contact_channel,
      mock_webhook_id, is_real_contact, notes, assignment_rule, escalation_hours
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)`
  ).run(
    deptId,
    deptName,
    scope,
    input.jurisdiction_type?.trim() || "District & Taluka",
    input.jurisdiction_mapping?.trim() || "All 16 Talukas",
    input.contact_email_demo?.trim() || `demo-${deptId.toLowerCase()}@example.invalid`,
    input.contact_channel?.trim() || "Portal & Mock Webhook",
    `MOCK-WEBHOOK-${deptId}`,
    input.notes?.trim() || "Created via Super Admin Command Center",
    input.assignment_rule?.trim() || "LOAD_BALANCED",
    Math.max(1, Number(input.escalation_hours) || 24)
  );

  invalidateReferenceCaches();
  await recordSystemAuditEvent({
    module: "DEPT_CATEGORY_SLA",
    targetId: deptId,
    session,
    action: "CREATE_DEPARTMENT",
    reason: `Created department ${deptId} (${deptName})`,
  });

  return { ok: true as const, departmentId: deptId };
}

export async function updateDepartment(
  session: SessionContext,
  input: {
    department_id: string;
    department_name?: string;
    service_scope?: string;
    jurisdiction_type?: string;
    jurisdiction_mapping?: string;
    contact_email_demo?: string;
    contact_channel?: string;
    assignment_rule?: string;
    escalation_hours?: number;
    notes?: string;
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const row = await db
    .prepare("SELECT * FROM departments WHERE department_id = ?")
    .get<Record<string, unknown>>(input.department_id);
  if (!row) {
    return { ok: false as const, error: "Department not found.", httpStatus: 404 as const };
  }

  await db.prepare(
    `UPDATE departments
     SET department_name = ?, service_scope = ?, jurisdiction_type = ?, jurisdiction_mapping = ?,
         contact_email_demo = ?, contact_channel = ?, assignment_rule = ?, escalation_hours = ?, notes = ?
     WHERE department_id = ?`
  ).run(
    input.department_name?.trim() || String(row.department_name),
    input.service_scope?.trim() || String(row.service_scope),
    input.jurisdiction_type?.trim() || String(row.jurisdiction_type),
    input.jurisdiction_mapping?.trim() || String(row.jurisdiction_mapping),
    input.contact_email_demo?.trim() || String(row.contact_email_demo),
    input.contact_channel?.trim() || String(row.contact_channel),
    input.assignment_rule?.trim() || String(row.assignment_rule ?? "LOAD_BALANCED"),
    input.escalation_hours !== undefined ? Math.max(1, Number(input.escalation_hours) || 24) : Number(row.escalation_hours ?? 24),
    input.notes !== undefined ? input.notes.trim() : String(row.notes),
    input.department_id
  );

  invalidateReferenceCaches();
  await recordSystemAuditEvent({
    module: "DEPT_CATEGORY_SLA",
    targetId: input.department_id,
    session,
    action: "UPDATE_DEPARTMENT",
    reason: `Updated department ${input.department_id} configuration/assignment rule`,
  });

  return { ok: true as const };
}

export async function deleteDepartmentSafe(session: SessionContext, departmentId: string) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const row = await db.prepare("SELECT department_id FROM departments WHERE department_id = ?").get(departmentId);
  if (!row) {
    return { ok: false as const, error: "Department not found.", httpStatus: 404 as const };
  }

  const grvCnt = Number((await db.prepare("SELECT COUNT(*) as cnt FROM grievances WHERE department_id = ?").get<{ cnt: number }>(departmentId))?.cnt ?? 0);
  const catCnt = Number((await db.prepare("SELECT COUNT(*) as cnt FROM categories WHERE responsible_department_id = ?").get<{ cnt: number }>(departmentId))?.cnt ?? 0);
  const incCnt = Number((await db.prepare("SELECT COUNT(*) as cnt FROM incidents WHERE department_id = ?").get<{ cnt: number }>(departmentId))?.cnt ?? 0);
  const stfCnt = Number((await db.prepare("SELECT COUNT(*) as cnt FROM staff_assignments WHERE department_id = ?").get<{ cnt: number }>(departmentId))?.cnt ?? 0);

  if (grvCnt > 0 || catCnt > 0 || incCnt > 0 || stfCnt > 0) {
    return {
      ok: false as const,
      error: `Cannot delete department ${departmentId}: actively referenced by ${grvCnt} grievance(s), ${catCnt} category(ies), ${incCnt} incident(s), and ${stfCnt} officer assignment(s). Reassign or remove dependencies first.`,
      httpStatus: 409 as const,
    };
  }

  await db.prepare("DELETE FROM departments WHERE department_id = ?").run(departmentId);
  invalidateReferenceCaches();
  await recordSystemAuditEvent({
    module: "DEPT_CATEGORY_SLA",
    targetId: departmentId,
    session,
    action: "DELETE_DEPARTMENT",
    reason: `Deleted unreferenced department ${departmentId}`,
  });
  return { ok: true as const };
}

export async function listCategoriesWithStats(session: SessionContext) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const rows = await db
    .prepare(
      `SELECT c.*,
              (SELECT COUNT(*) FROM grievances g WHERE g.category_id = c.category_id) as grievance_count,
              (SELECT COUNT(*) FROM grievances g WHERE g.category_id = c.category_id AND g.status NOT IN ('Resolved','Closed') AND g.is_quarantined = 0) as open_count,
              (SELECT COUNT(*) FROM staff_assignments sa WHERE sa.category_id = c.category_id) as staff_count
       FROM categories c
       ORDER BY c.category_id ASC`
    )
    .all<Record<string, unknown>>();

  return {
    ok: true as const,
    categories: rows.map((r) => ({
      category_id: String(r.category_id),
      category: String(r.category),
      subcategory: String(r.subcategory),
      responsible_department_id: String(r.responsible_department_id),
      responsible_department: String(r.responsible_department),
      default_assignee: String(r.default_assignee),
      sla_days: Number(r.sla_days),
      sensitive: Boolean(r.sensitive),
      identity_hiding: Boolean(r.identity_hiding),
      default_priority: String(r.default_priority) as PriorityLevel,
      auto_resolution_allowed: Boolean(r.auto_resolution_allowed),
      policy_note: String(r.policy_note),
      grievanceCount: Number(r.grievance_count ?? 0),
      openCount: Number(r.open_count ?? 0),
      staffCount: Number(r.staff_count ?? 0),
    })),
  };
}

export async function createCategory(
  session: SessionContext,
  input: {
    category_id: string;
    category: string;
    subcategory: string;
    responsible_department_id: string;
    default_assignee?: string;
    sla_days: number;
    sensitive?: boolean;
    identity_hiding?: boolean;
    default_priority?: PriorityLevel;
    auto_resolution_allowed?: boolean;
    policy_note?: string;
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const catId = input.category_id.trim().toUpperCase();
  const catName = input.category.trim();
  const subcat = input.subcategory.trim();
  const deptId = input.responsible_department_id.trim().toUpperCase();
  if (!catId || !catName || !subcat || !deptId) {
    return { ok: false as const, error: "category_id, category, subcategory, and responsible_department_id are required.", httpStatus: 400 as const };
  }

  const db = await getDb();
  if (await db.prepare("SELECT category_id FROM categories WHERE category_id = ?").get(catId)) {
    return { ok: false as const, error: `Category ${catId} already exists.`, httpStatus: 409 as const };
  }
  const dept = await db
    .prepare("SELECT department_id, department_name FROM departments WHERE department_id = ?")
    .get<{ department_id: string; department_name: string }>(deptId);
  if (!dept) {
    return { ok: false as const, error: `Responsible department ${deptId} not found.`, httpStatus: 404 as const };
  }

  const isSens = Boolean(input.sensitive);
  const autoAllowed = isSens ? 0 : (input.auto_resolution_allowed ?? true) ? 1 : 0;

  await db.prepare(
    `INSERT INTO categories (
      category_id, category, subcategory, responsible_department_id,
      responsible_department, default_assignee, sla_days, sensitive,
      identity_hiding, default_priority, auto_resolution_allowed, policy_note
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    catId,
    catName,
    subcat,
    dept.department_id,
    dept.department_name,
    input.default_assignee?.trim() || "Department Officer",
    Math.max(1, Number(input.sla_days) || 5),
    isSens ? 1 : 0,
    input.identity_hiding ? 1 : 0,
    input.default_priority || "MEDIUM",
    autoAllowed,
    input.policy_note?.trim() || "Configured via Super Admin Command Center"
  );

  invalidateReferenceCaches();
  await recordSystemAuditEvent({
    module: "DEPT_CATEGORY_SLA",
    targetId: catId,
    session,
    action: "CREATE_CATEGORY",
    reason: `Created category ${catId} (${subcat}) under ${dept.department_id}`,
  });

  return { ok: true as const, categoryId: catId };
}

export async function updateCategory(
  session: SessionContext,
  input: {
    category_id: string;
    category?: string;
    subcategory?: string;
    responsible_department_id?: string;
    default_assignee?: string;
    sla_days?: number;
    sensitive?: boolean;
    identity_hiding?: boolean;
    default_priority?: PriorityLevel;
    auto_resolution_allowed?: boolean;
    policy_note?: string;
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const row = await db
    .prepare("SELECT * FROM categories WHERE category_id = ?")
    .get<Record<string, unknown>>(input.category_id);
  if (!row) {
    return { ok: false as const, error: "Category not found.", httpStatus: 404 as const };
  }

  let deptId = String(row.responsible_department_id);
  let deptName = String(row.responsible_department);
  if (input.responsible_department_id && input.responsible_department_id !== deptId) {
    const dept = await db
      .prepare("SELECT department_id, department_name FROM departments WHERE department_id = ?")
      .get<{ department_id: string; department_name: string }>(input.responsible_department_id);
    if (!dept) {
      return { ok: false as const, error: "Responsible department not found.", httpStatus: 404 as const };
    }
    deptId = dept.department_id;
    deptName = dept.department_name;
  }

  const nextSens = input.sensitive !== undefined ? (input.sensitive ? 1 : 0) : Number(row.sensitive);
  const nextIdHide = input.identity_hiding !== undefined ? (input.identity_hiding ? 1 : 0) : Number(row.identity_hiding);
  const nextAuto = nextSens === 1 ? 0 : input.auto_resolution_allowed !== undefined ? (input.auto_resolution_allowed ? 1 : 0) : Number(row.auto_resolution_allowed);
  const nextSla = input.sla_days !== undefined ? Math.max(1, Number(input.sla_days) || 5) : Number(row.sla_days);

  await db.prepare(
    `UPDATE categories
     SET category = ?, subcategory = ?, responsible_department_id = ?, responsible_department = ?,
         default_assignee = ?, sla_days = ?, sensitive = ?, identity_hiding = ?,
         default_priority = ?, auto_resolution_allowed = ?, policy_note = ?
     WHERE category_id = ?`
  ).run(
    input.category?.trim() || String(row.category),
    input.subcategory?.trim() || String(row.subcategory),
    deptId,
    deptName,
    input.default_assignee?.trim() || String(row.default_assignee),
    nextSla,
    nextSens,
    nextIdHide,
    input.default_priority || String(row.default_priority),
    nextAuto,
    input.policy_note !== undefined ? input.policy_note.trim() : String(row.policy_note),
    input.category_id
  );

  invalidateReferenceCaches();
  await recordSystemAuditEvent({
    module: "DEPT_CATEGORY_SLA",
    targetId: input.category_id,
    session,
    action: "UPDATE_CATEGORY",
    reason: `Updated category ${input.category_id} (SLA=${nextSla}d, dept=${deptId})`,
  });

  return { ok: true as const };
}

export async function deleteCategorySafe(session: SessionContext, categoryId: string) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const row = await db.prepare("SELECT category_id FROM categories WHERE category_id = ?").get(categoryId);
  if (!row) {
    return { ok: false as const, error: "Category not found.", httpStatus: 404 as const };
  }

  const grvCnt = Number((await db.prepare("SELECT COUNT(*) as cnt FROM grievances WHERE category_id = ?").get<{ cnt: number }>(categoryId))?.cnt ?? 0);
  const incCnt = Number((await db.prepare("SELECT COUNT(*) as cnt FROM incidents WHERE category_id = ?").get<{ cnt: number }>(categoryId))?.cnt ?? 0);
  const stfCnt = Number((await db.prepare("SELECT COUNT(*) as cnt FROM staff_assignments WHERE category_id = ?").get<{ cnt: number }>(categoryId))?.cnt ?? 0);

  if (grvCnt > 0 || incCnt > 0 || stfCnt > 0) {
    return {
      ok: false as const,
      error: `Cannot delete category ${categoryId}: actively referenced by ${grvCnt} grievance(s), ${incCnt} incident(s), and ${stfCnt} officer assignment(s).`,
      httpStatus: 409 as const,
    };
  }

  await db.prepare("DELETE FROM categories WHERE category_id = ?").run(categoryId);
  invalidateReferenceCaches();
  await recordSystemAuditEvent({
    module: "DEPT_CATEGORY_SLA",
    targetId: categoryId,
    session,
    action: "DELETE_CATEGORY",
    reason: `Deleted unreferenced category ${categoryId}`,
  });
  return { ok: true as const };
}

export async function listSlaEscalationRules(session: SessionContext) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const rows = await db
    .prepare("SELECT * FROM sla_escalation_rules ORDER BY level_order ASC, rule_id ASC")
    .all<Record<string, unknown>>();

  const rules: SlaEscalationRuleRecord[] = rows.map((r) => ({
    rule_id: String(r.rule_id),
    level_order: Number(r.level_order),
    level_name: String(r.level_name),
    trigger_condition: String(r.trigger_condition),
    threshold_pct: Number(r.threshold_pct),
    escalate_to_role: String(r.escalate_to_role),
    auto_notify: Boolean(r.auto_notify),
    description: String(r.description),
    is_active: Boolean(r.is_active),
    updated_at: String(r.updated_at),
  }));
  return { ok: true as const, rules };
}

export async function upsertSlaEscalationRule(
  session: SessionContext,
  input: {
    rule_id: string;
    level_name?: string;
    threshold_pct?: number;
    escalate_to_role?: string;
    auto_notify?: boolean;
    description?: string;
    is_active?: boolean;
  }
) {
  if (session.role !== "ADMIN") {
    return { ok: false as const, error: "Forbidden: explicit Admin role required.", httpStatus: 403 as const };
  }
  const db = await getDb();
  const existing = await db
    .prepare("SELECT * FROM sla_escalation_rules WHERE rule_id = ?")
    .get<Record<string, unknown>>(input.rule_id);
  if (!existing) {
    return { ok: false as const, error: "SLA escalation rule not found.", httpStatus: 404 as const };
  }

  const now = new Date().toISOString();
  await db.prepare(
    `UPDATE sla_escalation_rules
     SET level_name = ?, threshold_pct = ?, escalate_to_role = ?, auto_notify = ?, description = ?, is_active = ?, updated_at = ?
     WHERE rule_id = ?`
  ).run(
    input.level_name?.trim() || String(existing.level_name),
    input.threshold_pct !== undefined ? Math.max(10, Math.min(500, Number(input.threshold_pct) || 80)) : Number(existing.threshold_pct),
    input.escalate_to_role?.trim() || String(existing.escalate_to_role),
    input.auto_notify !== undefined ? (input.auto_notify ? 1 : 0) : Number(existing.auto_notify),
    input.description?.trim() || String(existing.description),
    input.is_active !== undefined ? (input.is_active ? 1 : 0) : Number(existing.is_active),
    now,
    input.rule_id
  );

  invalidateReferenceCaches();
  await recordSystemAuditEvent({
    module: "DEPT_CATEGORY_SLA",
    targetId: input.rule_id,
    session,
    action: "UPDATE_SLA_ESCALATION_RULE",
    reason: `Updated SLA escalation rule ${input.rule_id}`,
  });

  return { ok: true as const };
}
