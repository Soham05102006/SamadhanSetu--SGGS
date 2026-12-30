"use client";

import type { ActivePolicyClientPayload } from "@/components/citizen/SubmitComplaintForm";
import { checkBackendReachable } from "./connectivity-service";
import { offlineBlobsToFiles } from "./draft-service";
import { listCitizenOfflineDrafts, putOfflineDraft } from "./offline-storage";
import type { OfflineDraftRecord } from "./offline-types";
import {
  classifySyncHttpFailure,
  computeBackoffWithJitterMs,
  MAX_OFFLINE_RETRIES,
} from "./retry-service";

let inMemorySyncPromise: Promise<SyncQueueSummary> | null = null;

export interface SyncQueueSummary {
  attempted: number;
  submitted: Array<{ draftId: string; grievanceId: string; status: string; deduplicated?: boolean }>;
  failedRetryable: number;
  requiresAction: number;
  skippedOffline: boolean;
}

function checkLocalPolicyCompatibility(
  item: OfflineDraftRecord,
  activePolicy: ActivePolicyClientPayload
): string[] {
  if (!item.policyVersionId || item.policyVersionId === activePolicy.version.version_id) {
    return [];
  }
  const cat = activePolicy.categories.find((c) => c.category_id === item.categoryId);
  if (!cat) return [];
  const missing: string[] = [];
  const fieldMap = new Map(activePolicy.fields.map((f) => [f.field_id, f]));
  for (const fid of cat.required_fields) {
    const val = item.answersJson?.[fid];
    if (val === undefined || val === null || (typeof val === "string" && val.trim() === "")) {
      missing.push(fid);
      continue;
    }
    const def = fieldMap.get(fid);
    if (def?.type === "integer" && def.constraint) {
      const m = def.constraint.match(/^(-?\d+)\.\.(-?\d+)$/);
      const num = typeof val === "number" ? val : Number(String(val).trim());
      if (!Number.isInteger(num) || (m && (num < Number(m[1]) || num > Number(m[2])))) {
        missing.push(fid);
      }
    }
  }
  return missing;
}

async function runSingleItemSync(
  item: OfflineDraftRecord,
  activePolicy: ActivePolicyClientPayload | null
): Promise<{
  updated: OfflineDraftRecord;
  submittedReceipt?: { draftId: string; grievanceId: string; status: string; deduplicated?: boolean };
}> {
  if (activePolicy) {
    const incompatible = checkLocalPolicyCompatibility(item, activePolicy);
    if (incompatible.length > 0) {
      const next: OfflineDraftRecord = {
        ...item,
        syncState: "REQUIRES_USER_ACTION",
        policyConflictFields: incompatible,
        lastError: `Policy updated (${item.policyVersionId} → ${activePolicy.version.version_id}). Please review: ${incompatible.join(", ")}.`,
        updatedAt: Date.now(),
      };
      await putOfflineDraft(next);
      return { updated: next };
    }
  }

  const syncingRecord: OfflineDraftRecord = {
    ...item,
    syncState: "SYNCING",
    updatedAt: Date.now(),
  };
  await putOfflineDraft(syncingRecord);

  const form = new FormData();
  form.append("complaintText", item.complaintText);
  form.append("language", item.language || "en");
  form.append("taluka", item.taluka);
  form.append("locality", item.locality);
  if (item.selectedGisLocation) {
    form.append("lat", String(item.selectedGisLocation.lat));
    form.append("lng", String(item.selectedGisLocation.lng));
    form.append("resolvedAddress", item.selectedGisLocation.resolvedAddress);
    if (item.selectedGisLocation.wardName) form.append("wardName", item.selectedGisLocation.wardName);
    form.append("locationMethod", item.selectedGisLocation.locationMethod);
    form.append("locationSelectedAt", item.selectedGisLocation.locationSelectedAt);
  }
  if (item.categoryId) form.append("categoryId", item.categoryId);
  if (item.citizenName) form.append("citizenName", item.citizenName);
  if (item.citizenContact) form.append("citizenContact", item.citizenContact);
  if (item.policyVersionId) form.append("policyVersionId", item.policyVersionId);
  form.append("answersJson", JSON.stringify(item.answersJson ?? {}));
  form.append("clientSubmissionId", item.clientSubmissionId);
  form.append("confirmed", "true");

  const files = offlineBlobsToFiles(item.evidenceFiles);
  for (const f of files) {
    form.append("attachments", f);
  }

  try {
    const res = await fetch("/api/grievances", {
      method: "POST",
      body: form,
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data?.grievanceId) {
      // Authoritative server confirmation received: safe to clear local evidence blobs
      const doneRecord: OfflineDraftRecord = {
        ...item,
        syncState: "SUBMITTED",
        grievanceId: String(data.grievanceId),
        evidenceFiles: [],
        lastError: null,
        policyConflictFields: undefined,
        updatedAt: Date.now(),
      };
      await putOfflineDraft(doneRecord);
      return {
        updated: doneRecord,
        submittedReceipt: {
          draftId: item.draftId,
          grievanceId: String(data.grievanceId),
          status: String(data.status || "Submitted"),
          deduplicated: Boolean(data.deduplicated),
        },
      };
    }

    const classified = classifySyncHttpFailure(res.status, data);
    const nextRetry = item.retryCount + 1;
    const exhausted =
      classified.nextState === "FAILED_RETRYABLE" && nextRetry >= MAX_OFFLINE_RETRIES;
    const nextRecord: OfflineDraftRecord = {
      ...item,
      syncState: exhausted ? "FAILED_FINAL" : classified.nextState,
      retryCount: nextRetry,
      nextRetryAt:
        !exhausted && classified.nextState === "FAILED_RETRYABLE"
          ? Date.now() + computeBackoffWithJitterMs(nextRetry)
          : null,
      lastError: classified.message,
      policyConflictFields: classified.conflictFields,
      updatedAt: Date.now(),
    };
    await putOfflineDraft(nextRecord);
    return { updated: nextRecord };
  } catch {
    const nextRetry = item.retryCount + 1;
    const exhausted = nextRetry >= MAX_OFFLINE_RETRIES;
    const nextRecord: OfflineDraftRecord = {
      ...item,
      syncState: exhausted ? "FAILED_FINAL" : "FAILED_RETRYABLE",
      retryCount: nextRetry,
      nextRetryAt: exhausted ? null : Date.now() + computeBackoffWithJitterMs(nextRetry),
      lastError: "Network interrupted during submission. Local draft & files are safe.",
      updatedAt: Date.now(),
    };
    await putOfflineDraft(nextRecord);
    return { updated: nextRecord };
  }
}

async function executeQueueSync(
  citizenUserId: string,
  opts?: { forceManual?: boolean }
): Promise<SyncQueueSummary> {
  const summary: SyncQueueSummary = {
    attempted: 0,
    submitted: [],
    failedRetryable: 0,
    requiresAction: 0,
    skippedOffline: false,
  };

  if (!citizenUserId) return summary;

  const reachable = await checkBackendReachable();
  if (!reachable) {
    summary.skippedOffline = true;
    return summary;
  }

  let activePolicy: ActivePolicyClientPayload | null = null;
  try {
    const pRes = await fetch("/api/policy/active", { cache: "no-store" });
    if (pRes.ok) activePolicy = (await pRes.json()) as ActivePolicyClientPayload;
  } catch {
    // server-side validation will still catch conflicts
  }

  const listRes = await listCitizenOfflineDrafts(citizenUserId);
  const now = Date.now();
  const candidates = (listRes.data ?? []).filter((item) => {
    if (item.syncState === "PENDING_SYNC") return true;
    if (item.syncState === "FAILED_RETRYABLE") {
      return opts?.forceManual || !item.nextRetryAt || now >= item.nextRetryAt;
    }
    if (opts?.forceManual && item.syncState === "FAILED_FINAL") return true;
    return false;
  });

  for (const item of candidates) {
    summary.attempted += 1;
    const res = await runSingleItemSync(item, activePolicy);
    if (res.submittedReceipt) {
      summary.submitted.push(res.submittedReceipt);
    } else if (res.updated.syncState === "FAILED_RETRYABLE") {
      summary.failedRetryable += 1;
    } else if (
      res.updated.syncState === "REQUIRES_USER_ACTION" ||
      res.updated.syncState === "FAILED_FINAL"
    ) {
      summary.requiresAction += 1;
    }
  }

  return summary;
}

/**
 * Synchronizes queued submissions for the authenticated citizen while preventing
 * concurrent duplicate sync runs across calls and tabs.
 */
export async function syncPendingCitizenQueue(
  citizenUserId: string,
  opts?: { forceManual?: boolean }
): Promise<SyncQueueSummary> {
  if (inMemorySyncPromise) {
    return inMemorySyncPromise;
  }

  const run = async (): Promise<SyncQueueSummary> => {
    if (typeof navigator !== "undefined" && "locks" in navigator && navigator.locks?.request) {
      return navigator.locks.request(
        `samadhan_offline_sync_${citizenUserId}`,
        { ifAvailable: true },
        async (lock) => {
          if (!lock) {
            return {
              attempted: 0,
              submitted: [],
              failedRetryable: 0,
              requiresAction: 0,
              skippedOffline: false,
            };
          }
          return executeQueueSync(citizenUserId, opts);
        }
      );
    }
    return executeQueueSync(citizenUserId, opts);
  };

  inMemorySyncPromise = run().finally(() => {
    inMemorySyncPromise = null;
  });
  return inMemorySyncPromise;
}
