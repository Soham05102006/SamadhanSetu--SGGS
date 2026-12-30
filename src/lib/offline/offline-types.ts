import type { SelectedGisLocation } from "@/components/citizen/NandedLocationPicker";

export type OfflineSyncState =
  | "DRAFT"
  | "PENDING_SYNC"
  | "SYNCING"
  | "SUBMITTED"
  | "FAILED_RETRYABLE"
  | "FAILED_FINAL"
  | "REQUIRES_USER_ACTION";

export interface OfflineEvidenceBlob {
  id: string;
  name: string;
  type: string;
  size: number;
  lastModified: number;
  blob: Blob;
}

export interface OfflineDraftRecord {
  draftId: string;
  citizenUserId: string;
  clientSubmissionId: string;
  complaintText: string;
  language: string;
  taluka: string;
  locality: string;
  selectedGisLocation: SelectedGisLocation | null;
  categoryId: string;
  citizenName: string;
  citizenContact: string;
  policyVersionId: string | null;
  answersJson: Record<string, unknown>;
  evidenceFiles: OfflineEvidenceBlob[];
  syncState: OfflineSyncState;
  retryCount: number;
  nextRetryAt: number | null;
  lastError: string | null;
  policyConflictFields?: string[];
  grievanceId?: string | null;
  createdAt: number;
  updatedAt: number;
}

export interface OfflineStorageResult<T = void> {
  ok: boolean;
  data?: T;
  errorCode?: "UNAVAILABLE" | "QUOTA_EXCEEDED" | "CORRUPTED" | "UNKNOWN";
  message?: string;
}
