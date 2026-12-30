"use client";

import {
  deleteCitizenOfflineDraft,
  listCitizenOfflineDrafts,
  putOfflineDraft,
} from "./offline-storage";
import type {
  OfflineDraftRecord,
  OfflineEvidenceBlob,
  OfflineStorageResult,
} from "./offline-types";

export function filesToOfflineBlobs(files: File[]): OfflineEvidenceBlob[] {
  return files.map((file, idx) => ({
    id: `EV-${idx}-${file.name}-${file.size}-${file.lastModified}`,
    name: file.name,
    type: file.type || "application/octet-stream",
    size: file.size,
    lastModified: file.lastModified || Date.now(),
    blob: file,
  }));
}

export function offlineBlobsToFiles(blobs: OfflineEvidenceBlob[]): File[] {
  if (typeof File === "undefined") return [];
  return (blobs || []).map(
    (b) =>
      new File([b.blob], b.name, {
        type: b.type || "application/octet-stream",
        lastModified: b.lastModified || Date.now(),
      })
  );
}

export function createClientSubmissionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `SUB-${crypto.randomUUID()}`;
  }
  return `SUB-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export async function saveCitizenDraft(
  record: OfflineDraftRecord
): Promise<OfflineStorageResult<OfflineDraftRecord>> {
  const res = await putOfflineDraft(record);
  if (!res.ok && res.errorCode === "QUOTA_EXCEEDED" && record.evidenceFiles.length > 0) {
    // Preserve text/location/answers even if device quota cannot fit large blobs
    const textOnlyRecord: OfflineDraftRecord = {
      ...record,
      evidenceFiles: [],
      lastError: res.message ?? "Device storage full; attachments could not be cached locally.",
    };
    const fallbackRes = await putOfflineDraft(textOnlyRecord);
    if (fallbackRes.ok) {
      return {
        ok: false,
        data: textOnlyRecord,
        errorCode: "QUOTA_EXCEEDED",
        message:
          "Device storage is full. Your complaint text and answers are saved, but attachments could not be retained locally.",
      };
    }
  }
  return res;
}

export async function loadCitizenActiveDraft(
  citizenUserId: string
): Promise<OfflineDraftRecord | null> {
  const res = await listCitizenOfflineDrafts(citizenUserId);
  const items = res.data ?? [];
  return items.find((d) => d.syncState === "DRAFT") ?? null;
}

export async function discardCitizenDraft(
  draftId: string,
  citizenUserId: string
): Promise<OfflineStorageResult> {
  return deleteCitizenOfflineDraft(draftId, citizenUserId);
}
