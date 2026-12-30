import type {
  ParsedPolicyPackage,
  PolicyCategoryInput,
  PolicyDepartmentInput,
  PolicyEvidenceMode,
  PolicyFieldInput,
  PolicyFieldType,
  PolicyLocalRuleInput,
  PolicyPackageRawFiles,
  PolicyValidationIssue,
} from "./policy-types";

export interface RawCsvTable {
  headers: string[];
  rows: Array<{ rowNumber: number; values: Record<string, string> }>;
  malformedRows: Array<{ rowNumber: number; expected: number; actual: number }>;
}

/**
 * UTF-8 / BOM-safe RFC-4180 CSV parser.
 * Handles quoted commas, escaped quotes (""), CRLF/LF line endings, and empty trailing lines.
 */
export function parseCsvTable(rawText: string): RawCsvTable {
  const clean = rawText.replace(/^\uFEFF/, "");
  const records: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r") {
      if (clean[i + 1] === "\n") i += 1;
      row.push(cell);
      records.push(row);
      row = [];
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      records.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    records.push(row);
  }

  const nonEmpty = records.filter((r) => r.some((v) => v.trim() !== ""));
  if (nonEmpty.length === 0) {
    return { headers: [], rows: [], malformedRows: [] };
  }

  const headers = nonEmpty[0].map((h) => h.trim());
  const rows: Array<{ rowNumber: number; values: Record<string, string> }> = [];
  const malformedRows: Array<{ rowNumber: number; expected: number; actual: number }> = [];

  for (let rIdx = 1; rIdx < nonEmpty.length; rIdx += 1) {
    const rec = nonEmpty[rIdx];
    const rowNumber = rIdx + 1;
    if (rec.length !== headers.length) {
      malformedRows.push({ rowNumber, expected: headers.length, actual: rec.length });
      continue;
    }
    const values: Record<string, string> = {};
    for (let cIdx = 0; cIdx < headers.length; cIdx += 1) {
      values[headers[cIdx]] = (rec[cIdx] ?? "").trim();
    }
    rows.push({ rowNumber, values });
  }

  return { headers, rows, malformedRows };
}

function parseBoolStrict(raw: string): boolean | null {
  const norm = raw.trim().toLowerCase();
  if (norm === "true" || norm === "1" || norm === "yes") return true;
  if (norm === "false" || norm === "0" || norm === "no") return false;
  return null;
}

function checkRequiredHeaders(
  file: string,
  actualHeaders: string[],
  requiredHeaders: string[],
  issues: PolicyValidationIssue[]
): boolean {
  const actualSet = new Set(actualHeaders);
  let ok = true;
  for (const h of requiredHeaders) {
    if (!actualSet.has(h)) {
      ok = false;
      issues.push({
        severity: "error",
        file,
        row: 1,
        column: h,
        code: "MISSING_COLUMN",
        message: `Required column "${h}" is missing from ${file}.`,
        suggestion: `Add the "${h}" column header to ${file}.`,
      });
    }
  }
  return ok;
}

export function parsePolicyPackageCsvs(files: PolicyPackageRawFiles): ParsedPolicyPackage {
  const parseIssues: PolicyValidationIssue[] = [];

  // 1. department_directory.csv
  const deptTable = parseCsvTable(files.department_directory_csv || "");
  for (const m of deptTable.malformedRows) {
    parseIssues.push({
      severity: "error",
      file: "department_directory.csv",
      row: m.rowNumber,
      code: "MALFORMED_CSV_ROW",
      message: `Row ${m.rowNumber} has ${m.actual} columns; expected ${m.expected}.`,
    });
  }
  checkRequiredHeaders(
    "department_directory.csv",
    deptTable.headers,
    [
      "department_id",
      "department_name",
      "service_scope",
      "jurisdiction_type",
      "jurisdiction_mapping",
      "contact_email_demo",
      "contact_channel",
      "mock_webhook_id",
      "is_real_contact",
      "notes",
    ],
    parseIssues
  );

  const departments: PolicyDepartmentInput[] = deptTable.rows.map(({ rowNumber, values }) => {
    const isReal = parseBoolStrict(values.is_real_contact ?? "false");
    if (isReal === null) {
      parseIssues.push({
        severity: "error",
        file: "department_directory.csv",
        row: rowNumber,
        column: "is_real_contact",
        code: "INVALID_BOOLEAN",
        message: `Invalid boolean "${values.is_real_contact}" for is_real_contact.`,
        suggestion: 'Use "True" or "False".',
      });
    }
    return {
      department_id: values.department_id ?? "",
      department_name: values.department_name ?? "",
      service_scope: values.service_scope ?? "",
      jurisdiction_type: values.jurisdiction_type ?? "",
      jurisdiction_mapping: values.jurisdiction_mapping ?? "",
      contact_email_demo: values.contact_email_demo ?? "",
      contact_channel: values.contact_channel ?? "",
      mock_webhook_id: values.mock_webhook_id ?? "",
      is_real_contact: Boolean(isReal),
      notes: values.notes ?? "",
      active: values.active !== undefined ? parseBoolStrict(values.active) !== false : true,
    };
  });

  // 2. grievance_category_master.csv
  const catTable = parseCsvTable(files.grievance_category_master_csv || "");
  for (const m of catTable.malformedRows) {
    parseIssues.push({
      severity: "error",
      file: "grievance_category_master.csv",
      row: m.rowNumber,
      code: "MALFORMED_CSV_ROW",
      message: `Row ${m.rowNumber} has ${m.actual} columns; expected ${m.expected}.`,
    });
  }
  checkRequiredHeaders(
    "grievance_category_master.csv",
    catTable.headers,
    [
      "category_id",
      "category",
      "subcategory",
      "responsible_department_id",
      "responsible_department",
      "default_assignee",
      "sla_days",
      "sensitive",
      "identity_hiding",
      "default_priority",
      "auto_resolution_allowed",
      "policy_note",
    ],
    parseIssues
  );

  const categories: PolicyCategoryInput[] = catTable.rows.map(({ rowNumber, values }) => {
    const slaNum = Number(values.sla_days);
    if (!Number.isInteger(slaNum) || slaNum <= 0) {
      parseIssues.push({
        severity: "error",
        file: "grievance_category_master.csv",
        row: rowNumber,
        column: "sla_days",
        code: "INVALID_SLA_DAYS",
        message: `Invalid sla_days "${values.sla_days}". Must be a positive integer.`,
        suggestion: "Set sla_days to a whole number >= 1.",
      });
    }

    const sensitive = parseBoolStrict(values.sensitive ?? "");
    const identityHiding = parseBoolStrict(values.identity_hiding ?? "");
    const autoRes = parseBoolStrict(values.auto_resolution_allowed ?? "");
    if (sensitive === null) {
      parseIssues.push({
        severity: "error",
        file: "grievance_category_master.csv",
        row: rowNumber,
        column: "sensitive",
        code: "INVALID_BOOLEAN",
        message: `Invalid boolean "${values.sensitive}" for sensitive.`,
      });
    }
    if (identityHiding === null) {
      parseIssues.push({
        severity: "error",
        file: "grievance_category_master.csv",
        row: rowNumber,
        column: "identity_hiding",
        code: "INVALID_BOOLEAN",
        message: `Invalid boolean "${values.identity_hiding}" for identity_hiding.`,
      });
    }
    if (autoRes === null) {
      parseIssues.push({
        severity: "error",
        file: "grievance_category_master.csv",
        row: rowNumber,
        column: "auto_resolution_allowed",
        code: "INVALID_BOOLEAN",
        message: `Invalid boolean "${values.auto_resolution_allowed}" for auto_resolution_allowed.`,
      });
    }

    const requiredFieldsRaw = values.required_fields ?? "";
    const required_fields = requiredFieldsRaw
      ? requiredFieldsRaw
          .split("|")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    const rawEvidence = (values.evidence_mode ?? "standard").trim() || "standard";
    const rawEscalation = (values.escalation_hours ?? "24|12").trim() || "24|12";

    return {
      category_id: values.category_id ?? "",
      category: values.category ?? "",
      subcategory: values.subcategory ?? "",
      responsible_department_id: values.responsible_department_id ?? "",
      responsible_department: values.responsible_department ?? "",
      default_assignee: values.default_assignee ?? "",
      sla_days: Number.isInteger(slaNum) ? slaNum : 0,
      sensitive: Boolean(sensitive),
      identity_hiding: Boolean(identityHiding),
      default_priority: (values.default_priority ?? "MEDIUM").toUpperCase() as PolicyCategoryInput["default_priority"],
      auto_resolution_allowed: Boolean(autoRes),
      label_en: values.label_en !== undefined ? values.label_en : undefined,
      label_hi: values.label_hi !== undefined ? values.label_hi : undefined,
      label_mr: values.label_mr !== undefined ? values.label_mr : undefined,
      policy_note: values.policy_note ?? "",
      required_fields,
      evidence_mode: rawEvidence as PolicyEvidenceMode,
      escalation_hours: rawEscalation,
    };
  });

  // 3. local_rules.csv
  const rulesTable = parseCsvTable(files.local_rules_csv || "");
  for (const m of rulesTable.malformedRows) {
    parseIssues.push({
      severity: "error",
      file: "local_rules.csv",
      row: m.rowNumber,
      code: "MALFORMED_CSV_ROW",
      message: `Row ${m.rowNumber} has ${m.actual} columns; expected ${m.expected}.`,
    });
  }
  checkRequiredHeaders(
    "local_rules.csv",
    rulesTable.headers,
    ["category_id", "taluka", "department_id", "sla_days", "require_review"],
    parseIssues
  );

  const localRules: PolicyLocalRuleInput[] = rulesTable.rows.map(({ rowNumber, values }) => {
    const slaNum = Number(values.sla_days);
    if (!Number.isInteger(slaNum) || slaNum <= 0) {
      parseIssues.push({
        severity: "error",
        file: "local_rules.csv",
        row: rowNumber,
        column: "sla_days",
        code: "INVALID_SLA_DAYS",
        message: `Invalid sla_days "${values.sla_days}" in local_rules.csv.`,
      });
    }
    const reqRev = parseBoolStrict(values.require_review ?? "");
    if (reqRev === null) {
      parseIssues.push({
        severity: "error",
        file: "local_rules.csv",
        row: rowNumber,
        column: "require_review",
        code: "INVALID_BOOLEAN",
        message: `Invalid boolean "${values.require_review}" for require_review.`,
      });
    }
    return {
      category_id: values.category_id ?? "",
      taluka: values.taluka ?? "",
      department_id: values.department_id ?? "",
      sla_days: Number.isInteger(slaNum) ? slaNum : 0,
      require_review: Boolean(reqRev),
    };
  });

  // 4. fields.csv
  const fieldsTable = parseCsvTable(files.fields_csv || "");
  for (const m of fieldsTable.malformedRows) {
    parseIssues.push({
      severity: "error",
      file: "fields.csv",
      row: m.rowNumber,
      code: "MALFORMED_CSV_ROW",
      message: `Row ${m.rowNumber} has ${m.actual} columns; expected ${m.expected}.`,
    });
  }
  checkRequiredHeaders(
    "fields.csv",
    fieldsTable.headers,
    ["field_id", "prompt", "type", "constraint"],
    parseIssues
  );

  const fields: PolicyFieldInput[] = fieldsTable.rows.map(({ values }, idx) => ({
    field_id: values.field_id ?? "",
    prompt: values.prompt ?? "",
    type: (values.type ?? "").toLowerCase() as PolicyFieldType,
    constraint: values.constraint ?? "",
    sort_order: idx + 1,
  }));

  return { departments, categories, localRules, fields, parseIssues };
}
