import { compareFileHashes } from "./policy-manifest";
import type {
  ActivePolicySnapshot,
  DetailedPolicyDiff,
  PolicyDiffFilterTag,
  PolicyDiffItem,
  PolicyRiskLevel,
  PolicyRiskSummary,
} from "./policy-types";

const RISK_RANK: Record<PolicyRiskLevel, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  CRITICAL: 4,
};

function maxRisk(a: PolicyRiskLevel, b: PolicyRiskLevel): PolicyRiskLevel {
  return RISK_RANK[a] >= RISK_RANK[b] ? a : b;
}

/**
 * Computes an explicit, unambiguous diff comparing `newSnapshot` against `oldSnapshot`.
 * Always labels direction as "Comparing <new> (new policy) against <old> (old policy)".
 */
export function computeDetailedPolicyDiff(
  newSnapshot: ActivePolicySnapshot,
  oldSnapshot: ActivePolicySnapshot | null
): DetailedPolicyDiff {
  const newId = newSnapshot.version.version_id;
  const oldId = oldSnapshot?.version.version_id ?? null;
  const heading = oldId
    ? `Comparing ${newId} (new policy) against ${oldId} (old policy)`
    : `Comparing ${newId} (new policy) against initial baseline (none)`;

  const { changedFiles, identicalFiles } = oldSnapshot
    ? compareFileHashes(newSnapshot.version.file_hashes, oldSnapshot.version.file_hashes)
    : {
        changedFiles: [
          "department_directory.csv",
          "grievance_category_master.csv",
          "local_rules.csv",
          "fields.csv",
        ],
        identicalFiles: [],
      };

  const identicalContent = Boolean(
    oldSnapshot &&
      newSnapshot.version.checksum &&
      oldSnapshot.version.checksum === oldSnapshot.version.checksum
  );

  const items: PolicyDiffItem[] = [];
  const oldCatMap = new Map((oldSnapshot?.categories ?? []).map((c) => [c.category_id, c]));
  const newCatMap = new Map(newSnapshot.categories.map((c) => [c.category_id, c]));

  let highestRisk: PolicyRiskLevel = "LOW";
  const riskReasons = new Set<string>();

  // Categories: Added & Changed
  for (const nextCat of newSnapshot.categories) {
    const prevCat = oldCatMap.get(nextCat.category_id);
    if (!prevCat) {
      const isCritical = nextCat.sensitive || nextCat.default_priority === "CRITICAL";
      const riskLevel: PolicyRiskLevel = isCritical ? "HIGH" : "MEDIUM";
      highestRisk = maxRisk(highestRisk, riskLevel);
      riskReasons.add(`Added category ${nextCat.category_id} (${nextCat.subcategory})`);
      items.push({
        itemType: "category",
        changeType: "ADDED",
        policyId: nextCat.category_id,
        categoryName: `${nextCat.category} — ${nextCat.subcategory}`,
        oldDepartment: null,
        newDepartment: nextCat.responsible_department_id,
        oldSlaDays: null,
        newSlaDays: nextCat.sla_days,
        oldEvidenceMode: null,
        newEvidenceMode: nextCat.evidence_mode,
        oldPriority: null,
        newPriority: nextCat.default_priority,
        oldHumanReview: null,
        newHumanReview: !nextCat.auto_resolution_allowed,
        riskLevel,
        productionImpact: `New category routed to ${nextCat.responsible_department_id} with ${nextCat.sla_days} working day SLA.`,
        filterTags: ["added", ...(riskLevel === "HIGH" ? ["high_risk" as const] : [])],
      });
      continue;
    }

    const deptChanged = prevCat.responsible_department_id !== nextCat.responsible_department_id;
    const slaChanged = prevCat.sla_days !== nextCat.sla_days;
    const evChanged = prevCat.evidence_mode !== nextCat.evidence_mode;
    const prioChanged = prevCat.default_priority !== nextCat.default_priority;
    const prevHuman = !prevCat.auto_resolution_allowed;
    const nextHuman = !nextCat.auto_resolution_allowed;
    const humanChanged = prevHuman !== nextHuman;
    const labelChanged =
      prevCat.category !== nextCat.category ||
      prevCat.subcategory !== nextCat.subcategory ||
      prevCat.policy_note !== nextCat.policy_note;

    if (!deptChanged && !slaChanged && !evChanged && !prioChanged && !humanChanged && !labelChanged) {
      continue;
    }

    let riskLevel: PolicyRiskLevel = "LOW";
    const impacts: string[] = [];
    const tags: PolicyDiffFilterTag[] = ["changed"];

    if (deptChanged) {
      tags.push("department", "high_risk");
      riskLevel = maxRisk(riskLevel, nextCat.sensitive ? "CRITICAL" : "HIGH");
      impacts.push(
        `Department reassigned from ${prevCat.responsible_department_id} to ${nextCat.responsible_department_id}`
      );
      if (nextCat.sensitive) {
        tags.push("sensitive");
        riskReasons.add(`Sensitive category ${nextCat.category_id} routing changed`);
      } else {
        riskReasons.add(`Department routing changed for ${nextCat.category_id}`);
      }
    }

    if (humanChanged && !nextHuman) {
      tags.push("sensitive", "high_risk");
      riskLevel = maxRisk(riskLevel, "CRITICAL");
      impacts.push("Mandatory human review removed (CRITICAL)");
      riskReasons.add(`Human review removed on ${nextCat.category_id}`);
    } else if (humanChanged) {
      tags.push("sensitive");
      riskLevel = maxRisk(riskLevel, "MEDIUM");
      impacts.push("Mandatory human review enabled");
    }

    if (prioChanged) {
      tags.push("priority", "high_risk");
      riskLevel = maxRisk(riskLevel, "HIGH");
      impacts.push(`Priority changed from ${prevCat.default_priority} to ${nextCat.default_priority}`);
      riskReasons.add(`Priority changed for ${nextCat.category_id}`);
    }

    if (slaChanged) {
      tags.push("sla");
      const delta = nextCat.sla_days - prevCat.sla_days;
      if (nextCat.default_priority === "CRITICAL" && delta > 0) {
        riskLevel = maxRisk(riskLevel, "CRITICAL");
        tags.push("high_risk");
        riskReasons.add(`Critical SLA increased on ${nextCat.category_id}`);
      } else {
        riskLevel = maxRisk(riskLevel, "MEDIUM");
      }
      impacts.push(
        delta < 0
          ? `Resolution deadline shortened by ${Math.abs(delta)} working day(s)`
          : `Resolution deadline extended by ${delta} working day(s)`
      );
    }

    if (evChanged) {
      tags.push("evidence");
      riskLevel = maxRisk(riskLevel, "MEDIUM");
      impacts.push(`Evidence mode changed from ${prevCat.evidence_mode} to ${nextCat.evidence_mode}`);
    }

    if (impacts.length === 0 && labelChanged) {
      impacts.push("Label or policy description updated");
    }

    highestRisk = maxRisk(highestRisk, riskLevel);
    items.push({
      itemType: "category",
      changeType: "CHANGED",
      policyId: nextCat.category_id,
      categoryName: `${nextCat.category} — ${nextCat.subcategory}`,
      oldDepartment: prevCat.responsible_department_id,
      newDepartment: nextCat.responsible_department_id,
      oldSlaDays: prevCat.sla_days,
      newSlaDays: nextCat.sla_days,
      oldEvidenceMode: prevCat.evidence_mode,
      newEvidenceMode: nextCat.evidence_mode,
      oldPriority: prevCat.default_priority,
      newPriority: nextCat.default_priority,
      oldHumanReview: prevHuman,
      newHumanReview: nextHuman,
      riskLevel,
      productionImpact: impacts.join("; "),
      filterTags: Array.from(new Set(tags)),
    });
  }

  // Categories: Removed
  for (const prevCat of oldSnapshot?.categories ?? []) {
    if (!newCatMap.has(prevCat.category_id)) {
      const riskLevel: PolicyRiskLevel = prevCat.sensitive ? "CRITICAL" : "HIGH";
      highestRisk = maxRisk(highestRisk, riskLevel);
      riskReasons.add(`Removed category ${prevCat.category_id}`);
      items.push({
        itemType: "category",
        changeType: "REMOVED",
        policyId: prevCat.category_id,
        categoryName: `${prevCat.category} — ${prevCat.subcategory}`,
        oldDepartment: prevCat.responsible_department_id,
        newDepartment: null,
        oldSlaDays: prevCat.sla_days,
        newSlaDays: null,
        oldEvidenceMode: prevCat.evidence_mode,
        newEvidenceMode: null,
        oldPriority: prevCat.default_priority,
        newPriority: null,
        oldHumanReview: !prevCat.auto_resolution_allowed,
        newHumanReview: null,
        riskLevel,
        productionImpact: `Category ${prevCat.category_id} removed from active taxonomy.`,
        filterTags: ["removed", "high_risk"],
      });
    }
  }

  // Local Rules diff
  const oldRuleMap = new Map(
    (oldSnapshot?.localRules ?? []).map((r) => [`${r.category_id}::${r.taluka}`, r])
  );
  const newRuleMap = new Map(
    newSnapshot.localRules.map((r) => [`${r.category_id}::${r.taluka}`, r])
  );

  for (const [key, nextRule] of newRuleMap.entries()) {
    const prevRule = oldRuleMap.get(key);
    const cat = newCatMap.get(nextRule.category_id);
    const catName = cat ? `${cat.subcategory} (${nextRule.taluka})` : key;
    if (!prevRule) {
      highestRisk = maxRisk(highestRisk, "HIGH");
      riskReasons.add(`Added local routing rule ${key}`);
      items.push({
        itemType: "local_rule",
        changeType: "ADDED",
        policyId: key,
        categoryName: catName,
        oldDepartment: null,
        newDepartment: nextRule.department_id,
        oldSlaDays: null,
        newSlaDays: nextRule.sla_days,
        oldEvidenceMode: null,
        newEvidenceMode: null,
        oldPriority: null,
        newPriority: null,
        oldHumanReview: null,
        newHumanReview: nextRule.require_review,
        riskLevel: "HIGH",
        productionImpact: `Taluka override routes ${nextRule.category_id} in ${nextRule.taluka} to ${nextRule.department_id} (${nextRule.sla_days}d SLA).`,
        filterTags: ["added", "department", "sla", "high_risk"],
      });
      continue;
    }

    if (
      prevRule.department_id !== nextRule.department_id ||
      prevRule.sla_days !== nextRule.sla_days ||
      prevRule.require_review !== nextRule.require_review
    ) {
      const ruleRisk: PolicyRiskLevel =
        prevRule.require_review && !nextRule.require_review
          ? "CRITICAL"
          : prevRule.department_id !== nextRule.department_id
            ? "HIGH"
            : "MEDIUM";
      highestRisk = maxRisk(highestRisk, ruleRisk);
      const tags: PolicyDiffFilterTag[] = ["changed"];
      if (prevRule.department_id !== nextRule.department_id) tags.push("department", "high_risk");
      if (prevRule.sla_days !== nextRule.sla_days) tags.push("sla");
      if (prevRule.require_review !== nextRule.require_review) tags.push("sensitive");
      items.push({
        itemType: "local_rule",
        changeType: "CHANGED",
        policyId: key,
        categoryName: catName,
        oldDepartment: prevRule.department_id,
        newDepartment: nextRule.department_id,
        oldSlaDays: prevRule.sla_days,
        newSlaDays: nextRule.sla_days,
        oldEvidenceMode: null,
        newEvidenceMode: null,
        oldPriority: null,
        newPriority: null,
        oldHumanReview: prevRule.require_review,
        newHumanReview: nextRule.require_review,
        riskLevel: ruleRisk,
        productionImpact: `Local rule (${nextRule.taluka}): Dept ${prevRule.department_id} -> ${nextRule.department_id}, SLA ${prevRule.sla_days}d -> ${nextRule.sla_days}d.`,
        filterTags: Array.from(new Set(tags)),
      });
    }
  }

  for (const [key, prevRule] of oldRuleMap.entries()) {
    if (!newRuleMap.has(key)) {
      highestRisk = maxRisk(highestRisk, "HIGH");
      items.push({
        itemType: "local_rule",
        changeType: "REMOVED",
        policyId: key,
        categoryName: key,
        oldDepartment: prevRule.department_id,
        newDepartment: null,
        oldSlaDays: prevRule.sla_days,
        newSlaDays: null,
        oldEvidenceMode: null,
        newEvidenceMode: null,
        oldPriority: null,
        newPriority: null,
        oldHumanReview: prevRule.require_review,
        newHumanReview: null,
        riskLevel: "HIGH",
        productionImpact: `Local override ${key} removed; falls back to category default.`,
        filterTags: ["removed", "high_risk"],
      });
    }
  }

  if (items.length >= 15 && RISK_RANK[highestRisk] < RISK_RANK.CRITICAL) {
    highestRisk = "CRITICAL";
    riskReasons.add(`Large-scale policy change (${items.length} rule modifications)`);
  }

  const riskScoreMap: Record<PolicyRiskLevel, number> = {
    LOW: 15,
    MEDIUM: 45,
    HIGH: 75,
    CRITICAL: 95,
  };

  const riskSummary: PolicyRiskSummary = {
    level: highestRisk,
    score: riskScoreMap[highestRisk],
    reasons: Array.from(riskReasons).slice(0, 8),
    requiresApproval: highestRisk === "CRITICAL" || highestRisk === "HIGH",
    blocksOneClickActivation: highestRisk === "CRITICAL",
  };

  return {
    heading,
    newVersionId: newId,
    oldVersionId: oldId,
    changedFiles,
    identicalFiles,
    identicalContent,
    riskSummary,
    counts: {
      added: items.filter((i) => i.changeType === "ADDED").length,
      removed: items.filter((i) => i.changeType === "REMOVED").length,
      changed: items.filter((i) => i.changeType === "CHANGED").length,
      departmentChanges: items.filter((i) => i.filterTags.includes("department")).length,
      slaChanges: items.filter((i) => i.filterTags.includes("sla")).length,
      evidenceChanges: items.filter((i) => i.filterTags.includes("evidence")).length,
      priorityChanges: items.filter((i) => i.filterTags.includes("priority")).length,
      sensitiveChanges: items.filter((i) => i.filterTags.includes("sensitive")).length,
      highRiskChanges: items.filter((i) => i.filterTags.includes("high_risk")).length,
    },
    items,
  };
}
