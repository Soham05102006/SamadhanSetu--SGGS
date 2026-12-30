import crypto from "node:crypto";
import type {
  ParsedPolicyPackage,
  PolicyManifest,
  PolicyPackageRawFiles,
} from "./policy-types";

function sha256Hex(content: string): string {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

function normalizeCell(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val)
    .normalize("NFC")
    .replace(/\r\n/g, "\n")
    .replace(/\s+/g, " ")
    .trim();
}

function canonicalizeRows<T>(rows: T[], keyFn: (row: T) => string, mapFn: (row: T) => Record<string, unknown>): string {
  const sorted = [...rows].sort((a, b) => keyFn(a).localeCompare(keyFn(b)));
  return sorted
    .map((r) => {
      const obj = mapFn(r);
      const keys = Object.keys(obj).sort();
      const canonicalObj: Record<string, string> = {};
      for (const k of keys) {
        canonicalObj[k] = normalizeCell(obj[k]);
      }
      return JSON.stringify(canonicalObj);
    })
    .join("\n");
}

function normalizeRawCsvFallback(raw: string): string {
  return raw
    .replace(/^\uFEFF/, "")
    .normalize("NFC")
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

/**
 * Builds a deterministic canonical SHA-256 manifest from parsed & normalized policy records.
 * Hashing canonical sorted rows ensures whitespace/BOM/row-order noise does not create false diffs,
 * while also hashing each file independently so admins can see exactly which files changed.
 */
export function buildCanonicalPolicyManifest(
  parsed: ParsedPolicyPackage,
  rawFiles?: PolicyPackageRawFiles
): PolicyManifest {
  const canonicalDepts = canonicalizeRows(
    parsed.departments,
    (d) => d.department_id,
    (d) => ({ ...d })
  );
  const canonicalCats = canonicalizeRows(
    parsed.categories,
    (c) => c.category_id,
    (c) => ({ ...c, required_fields: [...c.required_fields].sort().join("|") })
  );
  const canonicalRules = canonicalizeRows(
    parsed.localRules,
    (r) => `${r.category_id}::${r.taluka.toLowerCase()}`,
    (r) => ({ ...r })
  );
  const canonicalFields = canonicalizeRows(
    parsed.fields,
    (f) => f.field_id,
    (f) => ({ ...f })
  );

  // If parse had zero structured rows for a file (e.g. invalid raw file), fall back to normalized raw text
  const deptPayload =
    canonicalDepts || (rawFiles ? normalizeRawCsvFallback(rawFiles.department_directory_csv) : "");
  const catPayload =
    canonicalCats || (rawFiles ? normalizeRawCsvFallback(rawFiles.grievance_category_master_csv) : "");
  const rulePayload =
    canonicalRules || (rawFiles ? normalizeRawCsvFallback(rawFiles.local_rules_csv) : "");
  const fieldPayload =
    canonicalFields || (rawFiles ? normalizeRawCsvFallback(rawFiles.fields_csv) : "");

  const fileHashes: Record<string, string> = {
    "department_directory.csv": sha256Hex(deptPayload),
    "grievance_category_master.csv": sha256Hex(catPayload),
    "local_rules.csv": sha256Hex(rulePayload),
    "fields.csv": sha256Hex(fieldPayload),
  };

  const filesIncluded = Object.keys(fileHashes);
  const manifestSeed = filesIncluded.map((f) => `${f}:${fileHashes[f]}`).join("\n");
  const packageHash = sha256Hex(manifestSeed);

  return {
    algorithm: "SHA-256",
    packageHash,
    fileHashes,
    filesIncluded,
    canonicalRowCounts: {
      departments: parsed.departments.length,
      categories: parsed.categories.length,
      localRules: parsed.localRules.length,
      fields: parsed.fields.length,
    },
    generatedAt: new Date().toISOString(),
  };
}

export function compareFileHashes(
  hashesA: Record<string, string> | undefined,
  hashesB: Record<string, string> | undefined
): { changedFiles: string[]; identicalFiles: string[] } {
  const allFiles = Array.from(
    new Set([...Object.keys(hashesA ?? {}), ...Object.keys(hashesB ?? {})])
  ).sort();
  const changedFiles: string[] = [];
  const identicalFiles: string[] = [];
  for (const file of allFiles) {
    if ((hashesA?.[file] ?? "") === (hashesB?.[file] ?? "")) {
      identicalFiles.push(file);
    } else {
      changedFiles.push(file);
    }
  }
  return { changedFiles, identicalFiles };
}
