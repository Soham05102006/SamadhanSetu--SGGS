import type {
  ParsedPolicyPackage,
  PolicyValidationIssue,
  PolicyValidationReport,
} from "./policy-types";

const ALLOWED_PRIORITIES = new Set(["LOW", "MEDIUM", "HIGH", "CRITICAL"]);
const ALLOWED_FIELD_TYPES = new Set(["text", "integer", "boolean", "enum"]);
const ALLOWED_EVIDENCE_MODES = new Set(["standard", "before_after", "officer_note"]);

export function validateParsedPolicyPackage(pkg: ParsedPolicyPackage): PolicyValidationReport {
  const errors: PolicyValidationIssue[] = [];
  const warnings: PolicyValidationIssue[] = [];
  const infos: PolicyValidationIssue[] = [];

  for (const issue of pkg.parseIssues) {
    if (issue.severity === "error") errors.push(issue);
    else if (issue.severity === "warning") warnings.push(issue);
    else infos.push(issue);
  }

  if (pkg.departments.length === 0) {
    errors.push({
      severity: "error",
      file: "department_directory.csv",
      row: null,
      code: "EMPTY_DEPARTMENTS",
      message: "department_directory.csv must contain at least one department.",
      suggestion: "Include at least one active department row.",
    });
  }
  if (pkg.categories.length === 0) {
    errors.push({
      severity: "error",
      file: "grievance_category_master.csv",
      row: null,
      code: "EMPTY_CATEGORIES",
      message: "grievance_category_master.csv must contain at least one category.",
      suggestion: "Include at least one grievance category row.",
    });
  }

  // 1. Validate departments, duplicate department_id, inactive status
  const deptIds = new Set<string>();
  const inactiveDeptIds = new Set<string>();
  const referencedDeptIds = new Set<string>();

  pkg.departments.forEach((d, idx) => {
    const row = idx + 2;
    if (!d.department_id) {
      errors.push({
        severity: "error",
        file: "department_directory.csv",
        row,
        column: "department_id",
        code: "MISSING_DEPARTMENT_ID",
        message: "department_id is required.",
        suggestion: "Provide a unique department_id (e.g. D001).",
      });
      return;
    }
    if (deptIds.has(d.department_id)) {
      errors.push({
        severity: "error",
        file: "department_directory.csv",
        row,
        column: "department_id",
        code: "DUPLICATE_DEPARTMENT_ID",
        message: `Duplicate department_id "${d.department_id}".`,
        suggestion: "Ensure each department_id appears only once.",
      });
    }
    deptIds.add(d.department_id);
    if (d.active === false) {
      inactiveDeptIds.add(d.department_id);
    }
  });

  // 2. Validate fields & duplicate field_id
  const fieldIds = new Set<string>();
  pkg.fields.forEach((f, idx) => {
    const row = idx + 2;
    if (!f.field_id) {
      errors.push({
        severity: "error",
        file: "fields.csv",
        row,
        column: "field_id",
        code: "MISSING_FIELD_ID",
        message: "field_id is required.",
        suggestion: "Provide a unique field_id.",
      });
      return;
    }
    if (fieldIds.has(f.field_id)) {
      errors.push({
        severity: "error",
        file: "fields.csv",
        row,
        column: "field_id",
        code: "DUPLICATE_FIELD_ID",
        message: `Duplicate field_id "${f.field_id}".`,
        suggestion: "Remove or rename the duplicate field_id.",
      });
    }
    fieldIds.add(f.field_id);

    if (!f.prompt) {
      errors.push({
        severity: "error",
        file: "fields.csv",
        row,
        column: "prompt",
        code: "MISSING_FIELD_PROMPT",
        message: `Field "${f.field_id}" is missing a prompt.`,
        suggestion: "Provide a citizen-facing prompt label.",
      });
    }

    if (!ALLOWED_FIELD_TYPES.has(f.type)) {
      errors.push({
        severity: "error",
        file: "fields.csv",
        row,
        column: "type",
        code: "INVALID_FIELD_TYPE",
        message: `Unsupported field type "${f.type}" for "${f.field_id}".`,
        suggestion: "Allowed types: text, integer, boolean, enum.",
      });
    } else if (f.type === "integer" && f.constraint) {
      const m = f.constraint.match(/^(-?\d+)\.\.(-?\d+)$/);
      if (!m || Number(m[1]) > Number(m[2])) {
        errors.push({
          severity: "error",
          file: "fields.csv",
          row,
          column: "constraint",
          code: "INVALID_INTEGER_RANGE",
          message: `Invalid integer range "${f.constraint}" for "${f.field_id}".`,
          suggestion: 'Use "min..max" with min <= max (e.g. "1..100").',
        });
      }
    } else if (f.type === "enum") {
      const choices = f.constraint.split("|").map((s) => s.trim()).filter(Boolean);
      if (choices.length < 2) {
        errors.push({
          severity: "error",
          file: "fields.csv",
          row,
          column: "constraint",
          code: "INVALID_ENUM_CHOICES",
          message: `Enum field "${f.field_id}" must define at least 2 pipe-separated choices.`,
          suggestion: 'Provide pipe-separated choices (e.g. "LOW|MEDIUM|HIGH").',
        });
      }
    }
  });

  // 3. Validate categories: duplicates, dept refs, inactive depts, SLA safety, multilingual labels, fields, escalation
  const catIds = new Set<string>();
  const catMap = new Map<string, (typeof pkg.categories)[number]>();

  pkg.categories.forEach((c, idx) => {
    const row = idx + 2;
    if (!c.category_id) {
      errors.push({
        severity: "error",
        file: "grievance_category_master.csv",
        row,
        column: "category_id",
        code: "MISSING_CATEGORY_ID",
        message: "category_id is required.",
        suggestion: "Provide a unique category_id (e.g. C001).",
      });
      return;
    }
    if (catIds.has(c.category_id)) {
      errors.push({
        severity: "error",
        file: "grievance_category_master.csv",
        row,
        column: "category_id",
        code: "DUPLICATE_CATEGORY_ID",
        message: `Duplicate category_id "${c.category_id}".`,
        suggestion: "Ensure each category_id appears only once.",
      });
    }
    catIds.add(c.category_id);
    catMap.set(c.category_id, c);

    if (!c.category.trim() || !c.subcategory.trim()) {
      errors.push({
        severity: "error",
        file: "grievance_category_master.csv",
        row,
        column: "subcategory",
        code: "MISSING_CATEGORY_LABEL",
        message: `Category "${c.category_id}" is missing category or subcategory label.`,
        suggestion: "Populate both category and subcategory columns.",
      });
    }

    // Multilingual translation validation when explicit translation columns are present
    const hasExplicitI18nCols =
      c.label_en !== undefined || c.label_hi !== undefined || c.label_mr !== undefined;
    if (hasExplicitI18nCols) {
      if (!c.label_en?.trim()) {
        errors.push({
          severity: "error",
          file: "grievance_category_master.csv",
          row,
          column: "label_en",
          code: "MISSING_TRANSLATION_EN",
          message: `Category "${c.category_id}" is missing English translation (label_en).`,
          suggestion: "Provide a non-empty English label.",
        });
      }
      if (!c.label_hi?.trim()) {
        errors.push({
          severity: "error",
          file: "grievance_category_master.csv",
          row,
          column: "label_hi",
          code: "MISSING_TRANSLATION_HI",
          message: `Category "${c.category_id}" is missing Hindi translation (label_hi).`,
          suggestion: "Provide a non-empty Hindi label.",
        });
      }
      if (!c.label_mr?.trim()) {
        errors.push({
          severity: "error",
          file: "grievance_category_master.csv",
          row,
          column: "label_mr",
          code: "MISSING_TRANSLATION_MR",
          message: `Category "${c.category_id}" is missing Marathi translation (label_mr).`,
          suggestion: "Provide a non-empty Marathi label.",
        });
      }
    }

    if (!deptIds.has(c.responsible_department_id)) {
      errors.push({
        severity: "error",
        file: "grievance_category_master.csv",
        row,
        column: "responsible_department_id",
        code: "UNKNOWN_DEPARTMENT",
        message: `Category "${c.category_id}" references unknown department "${c.responsible_department_id}".`,
        suggestion: "Reference a valid department_id from department_directory.csv.",
      });
    } else {
      referencedDeptIds.add(c.responsible_department_id);
      if (inactiveDeptIds.has(c.responsible_department_id)) {
        errors.push({
          severity: "error",
          file: "grievance_category_master.csv",
          row,
          column: "responsible_department_id",
          code: "INACTIVE_DEPARTMENT_REFERENCE",
          message: `Category "${c.category_id}" is assigned to inactive department "${c.responsible_department_id}".`,
          suggestion: "Reassign to an active department or reactivate the department.",
        });
      }
    }

    if (!Number.isInteger(c.sla_days) || c.sla_days <= 0 || c.sla_days > 365) {
      errors.push({
        severity: "error",
        file: "grievance_category_master.csv",
        row,
        column: "sla_days",
        code: "INVALID_SLA_VALUE",
        message: `Category "${c.category_id}" has invalid SLA (${c.sla_days} days).`,
        suggestion: "Set sla_days to a positive integer between 1 and 365.",
      });
    } else if (c.default_priority === "CRITICAL" && c.sla_days > 3) {
      errors.push({
        severity: "error",
        file: "grievance_category_master.csv",
        row,
        column: "sla_days",
        code: "UNSAFE_CRITICAL_SLA",
        message: `CRITICAL category "${c.category_id}" has unsafe SLA of ${c.sla_days} days (max 3 days allowed).`,
        suggestion: "Reduce sla_days to 3 or fewer working days for CRITICAL priority.",
      });
    } else if (c.default_priority === "HIGH" && c.sla_days > 7) {
      warnings.push({
        severity: "warning",
        file: "grievance_category_master.csv",
        row,
        column: "sla_days",
        code: "HIGH_PRIORITY_LONG_SLA",
        message: `HIGH priority category "${c.category_id}" has SLA of ${c.sla_days} days (> 7 days).`,
        suggestion: "Consider tightening SLA to <= 7 working days.",
      });
    }

    if (!ALLOWED_PRIORITIES.has(c.default_priority)) {
      errors.push({
        severity: "error",
        file: "grievance_category_master.csv",
        row,
        column: "default_priority",
        code: "INVALID_PRIORITY",
        message: `Invalid default_priority "${c.default_priority}" for category "${c.category_id}".`,
        suggestion: "Use LOW, MEDIUM, HIGH, or CRITICAL.",
      });
    }

    if ((c.sensitive || c.identity_hiding) && c.auto_resolution_allowed) {
      errors.push({
        severity: "error",
        file: "grievance_category_master.csv",
        row,
        column: "auto_resolution_allowed",
        code: "UNSAFE_CLOSURE_POLICY",
        message: `Protected category "${c.category_id}" (sensitive=${c.sensitive}, identity_hiding=${c.identity_hiding}) cannot bypass mandatory human review.`,
        suggestion: "Set auto_resolution_allowed to False for sensitive or identity-protected categories.",
      });
    }

    for (const fId of c.required_fields) {
      if (!fieldIds.has(fId)) {
        errors.push({
          severity: "error",
          file: "grievance_category_master.csv",
          row,
          column: "required_fields",
          code: "UNKNOWN_FIELD",
          message: `Category "${c.category_id}" requires unknown field "${fId}".`,
          suggestion: "Ensure every field_id in required_fields exists in fields.csv.",
        });
      }
    }

    if (!ALLOWED_EVIDENCE_MODES.has(c.evidence_mode)) {
      errors.push({
        severity: "error",
        file: "grievance_category_master.csv",
        row,
        column: "evidence_mode",
        code: "INVALID_EVIDENCE_MODE",
        message: `Unsupported evidence_mode "${c.evidence_mode}" on category "${c.category_id}".`,
        suggestion: "Use standard, before_after, or officer_note.",
      });
    }

    const escParts = c.escalation_hours.split("|").map((p) => Number(p.trim()));
    if (escParts.length !== 2 || escParts.some((n) => !Number.isInteger(n) || n <= 0)) {
      errors.push({
        severity: "error",
        file: "grievance_category_master.csv",
        row,
        column: "escalation_hours",
        code: "INVALID_ESCALATION_HOURS",
        message: `Invalid escalation_hours "${c.escalation_hours}" on category "${c.category_id}".`,
        suggestion: 'Use "supervisorHours|seniorHours" with positive integers (e.g. "24|12").',
      });
    } else if (escParts[1] > escParts[0]) {
      warnings.push({
        severity: "warning",
        file: "grievance_category_master.csv",
        row,
        column: "escalation_hours",
        code: "INVERTED_ESCALATION_WINDOW",
        message: `Category "${c.category_id}" has senior escalation (${escParts[1]}h) > supervisor escalation (${escParts[0]}h).`,
        suggestion: "Typically senior escalation window should be <= supervisor window.",
      });
    }
  });

  // 4. Validate local rules: duplicates, case-insensitive conflicts, SLA safety, sensitive review, circular/conflicting routing
  const localRuleExactKeys = new Set<string>();
  const localRuleNormalizedKeys = new Map<
    string,
    { department_id: string; sla_days: number; row: number; taluka: string }
  >();

  pkg.localRules.forEach((r, idx) => {
    const row = idx + 2;
    const exactKey = `${r.category_id}::${r.taluka}`;
    const normKey = `${r.category_id.trim().toUpperCase()}::${r.taluka.trim().toLowerCase()}`;

    if (localRuleExactKeys.has(exactKey)) {
      errors.push({
        severity: "error",
        file: "local_rules.csv",
        row,
        column: "category_id",
        code: "DUPLICATE_LOCAL_RULE",
        message: `Duplicate local rule for (${r.category_id}, ${r.taluka}).`,
        suggestion: "Keep only one local rule per (category_id, taluka) pair.",
      });
    }
    localRuleExactKeys.add(exactKey);

    const prevNorm = localRuleNormalizedKeys.get(normKey);
    if (prevNorm && (prevNorm.department_id !== r.department_id || prevNorm.sla_days !== r.sla_days)) {
      errors.push({
        severity: "error",
        file: "local_rules.csv",
        row,
        column: "taluka",
        code: "CONFLICTING_LOCAL_RULE",
        message: `Conflicting local rules for (${r.category_id}, ${r.taluka}) vs row ${prevNorm.row} (${prevNorm.taluka}).`,
        suggestion: "Merge or resolve conflicting department/SLA overrides for the same locality and category.",
      });
    } else {
      localRuleNormalizedKeys.set(normKey, {
        department_id: r.department_id,
        sla_days: r.sla_days,
        row,
        taluka: r.taluka,
      });
    }

    if (!catIds.has(r.category_id)) {
      errors.push({
        severity: "error",
        file: "local_rules.csv",
        row,
        column: "category_id",
        code: "UNKNOWN_CATEGORY",
        message: `Local rule references unknown category_id "${r.category_id}".`,
        suggestion: "Use a category_id defined in grievance_category_master.csv.",
      });
    } else {
      const cat = catMap.get(r.category_id);
      if (cat && (cat.sensitive || cat.identity_hiding) && !r.require_review) {
        warnings.push({
          severity: "warning",
          file: "local_rules.csv",
          row,
          column: "require_review",
          code: "SENSITIVE_LOCAL_RULE_NOTE",
          message: `Local rule for sensitive category "${r.category_id}" in "${r.taluka}" has require_review=False; category-level mandatory human review still applies.`,
          suggestion: "Set require_review=True explicitly for clarity.",
        });
      }
      if (cat && cat.default_priority === "CRITICAL" && r.sla_days > 3) {
        errors.push({
          severity: "error",
          file: "local_rules.csv",
          row,
          column: "sla_days",
          code: "UNSAFE_LOCAL_CRITICAL_SLA",
          message: `Local rule for CRITICAL category "${r.category_id}" in "${r.taluka}" has unsafe SLA ${r.sla_days} days.`,
          suggestion: "Keep local SLA <= 3 days for CRITICAL categories.",
        });
      }
    }

    if (!deptIds.has(r.department_id)) {
      errors.push({
        severity: "error",
        file: "local_rules.csv",
        row,
        column: "department_id",
        code: "UNKNOWN_DEPARTMENT",
        message: `Local rule references unknown department_id "${r.department_id}".`,
        suggestion: "Reference a valid department_id from department_directory.csv.",
      });
    } else {
      referencedDeptIds.add(r.department_id);
      if (inactiveDeptIds.has(r.department_id)) {
        errors.push({
          severity: "error",
          file: "local_rules.csv",
          row,
          column: "department_id",
          code: "INACTIVE_DEPARTMENT_REFERENCE",
          message: `Local rule routes (${r.category_id}, ${r.taluka}) to inactive department "${r.department_id}".`,
          suggestion: "Route to an active department.",
        });
      }
    }

    if (!r.taluka) {
      errors.push({
        severity: "error",
        file: "local_rules.csv",
        row,
        column: "taluka",
        code: "MISSING_TALUKA",
        message: "taluka is required in local_rules.csv.",
        suggestion: "Specify the taluka or locality name.",
      });
    }

    if (!Number.isInteger(r.sla_days) || r.sla_days <= 0 || r.sla_days > 365) {
      errors.push({
        severity: "error",
        file: "local_rules.csv",
        row,
        column: "sla_days",
        code: "INVALID_LOCAL_SLA",
        message: `Local rule (${r.category_id}, ${r.taluka}) has invalid SLA (${r.sla_days} days).`,
        suggestion: "Set sla_days between 1 and 365.",
      });
    }
  });

  // 5. Orphan departments check (warning)
  for (const d of pkg.departments) {
    if (d.department_id && !referencedDeptIds.has(d.department_id)) {
      warnings.push({
        severity: "warning",
        file: "department_directory.csv",
        row: null,
        column: "department_id",
        code: "ORPHAN_DEPARTMENT",
        message: `Department "${d.department_id}" (${d.department_name}) is not referenced by any category or local rule.`,
        suggestion: "Assign at least one category/rule or mark it inactive if unused.",
      });
    }
  }

  infos.push({
    severity: "info",
    file: "manifest",
    row: null,
    code: "VALIDATION_SUMMARY",
    message: `Validated ${pkg.departments.length} departments, ${pkg.categories.length} categories, ${pkg.localRules.length} local rules, and ${pkg.fields.length} dynamic fields.`,
  });

  return {
    valid: errors.length === 0,
    errors,
    warnings,
    infos,
    summary: {
      departmentsCount: pkg.departments.length,
      categoriesCount: pkg.categories.length,
      localRulesCount: pkg.localRules.length,
      fieldsCount: pkg.fields.length,
    },
  };
}
