"use client";

import type { OfflineDraftRecord, OfflineStorageResult } from "./offline-types";

const DB_NAME = "samadhan_offline_v1";
const DB_VERSION = 1;
const STORE_NAME = "drafts";

function isIndexedDbAvailable(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!isIndexedDbAvailable()) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: "draftId" });
        store.createIndex("by_citizen", "citizenUserId", { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error("Failed to open IndexedDB"));
  });
}

function classifyStorageError(err: unknown): OfflineStorageResult<never> {
  const name = err instanceof DOMException ? err.name : "";
  if (name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED") {
    return {
      ok: false,
      errorCode: "QUOTA_EXCEEDED",
      message:
        "Device storage is full. Text draft is preserved, but large attachments could not be saved locally.",
    };
  }
  return {
    ok: false,
    errorCode: "UNKNOWN",
    message: err instanceof Error ? err.message : "Local storage error.",
  };
}

export async function putOfflineDraft(
  record: OfflineDraftRecord
): Promise<OfflineStorageResult<OfflineDraftRecord>> {
  if (!isIndexedDbAvailable()) {
    return { ok: false, errorCode: "UNAVAILABLE", message: "IndexedDB is unavailable." };
  }
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB write failed"));
      tx.onabort = () => reject(tx.error || new Error("IndexedDB write aborted"));
    });
    db.close();
    return { ok: true, data: record };
  } catch (err) {
    return classifyStorageError(err);
  }
}

export async function listCitizenOfflineDrafts(
  citizenUserId: string
): Promise<OfflineStorageResult<OfflineDraftRecord[]>> {
  if (!isIndexedDbAvailable() || !citizenUserId) {
    return { ok: true, data: [] };
  }
  try {
    const db = await openOfflineDb();
    const rows = await new Promise<OfflineDraftRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const idx = tx.objectStore(STORE_NAME).index("by_citizen");
      const req = idx.getAll(IDBKeyRange.only(citizenUserId));
      req.onsuccess = () => resolve((req.result as OfflineDraftRecord[]) || []);
      req.onerror = () => reject(req.error || new Error("IndexedDB read failed"));
    });
    db.close();
    // Filter out malformed records safely
    const valid = rows
      .filter(
        (r) =>
          r &&
          typeof r.draftId === "string" &&
          r.citizenUserId === citizenUserId &&
          typeof r.clientSubmissionId === "string"
      )
      .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return { ok: true, data: valid };
  } catch (err) {
    return {
      ok: false,
      data: [],
      errorCode: "CORRUPTED",
      message: err instanceof Error ? err.message : "Failed to read local drafts.",
    };
  }
}

export async function deleteCitizenOfflineDraft(
  draftId: string,
  citizenUserId: string
): Promise<OfflineStorageResult> {
  if (!isIndexedDbAvailable() || !citizenUserId) {
    return { ok: true };
  }
  try {
    const db = await openOfflineDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(draftId);
      getReq.onsuccess = () => {
        const existing = getReq.result as OfflineDraftRecord | undefined;
        if (existing && existing.citizenUserId === citizenUserId) {
          store.delete(draftId);
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error("IndexedDB delete failed"));
    });
    db.close();
    return { ok: true };
  } catch (err) {
    return classifyStorageError(err);
  }
}
