"use client";

import { createClientSubmissionId } from "./draft-service";
import { listCitizenOfflineDrafts, putOfflineDraft } from "./offline-storage";
import type { OfflineDraftRecord, OfflineStorageResult } from "./offline-types";

export async function enqueueOfflineSubmission(
  draft: Omit<OfflineDraftRecord, "syncState" | "retryCount" | "nextRetryAt" | "lastError"> & {
    clientSubmissionId?: string;
  }
): Promise<OfflineStorageResult<OfflineDraftRecord>> {
  const now = Date.now();
  const record: OfflineDraftRecord = {
    ...draft,
    clientSubmissionId: draft.clientSubmissionId || createClientSubmissionId(),
    syncState: "PENDING_SYNC",
    retryCount: 0,
    nextRetryAt: null,
    lastError: null,
    grievanceId: null,
    updatedAt: now,
  };
  return putOfflineDraft(record);
}

export async function listPendingCitizenQueue(
  citizenUserId: string
): Promise<OfflineDraftRecord[]> {
  const res = await listCitizenOfflineDrafts(citizenUserId);
  return (res.data ?? []).filter((d) => d.syncState !== "DRAFT");
}
