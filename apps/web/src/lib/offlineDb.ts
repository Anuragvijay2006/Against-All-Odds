"use client";

import type {
  ComplaintDraftPayload,
  ComplaintItem,
  I18nBundle,
  LanguageMeta,
  PredictiveAlert,
  RewardsProfileResponse,
  UserPublic,
  Ward,
} from "./api";

const DB_NAME = "cvi_offline_db";
const DB_VERSION = 1;
const STORE_DRAFTS = "drafts";
const STORE_CACHE = "cache";
const FALLBACK_DRAFTS_KEY = "cvi_fallback_drafts_v1";
const FALLBACK_CACHE_KEY = "cvi_fallback_cache_v1";

export type OfflineDraftStatus = "pending" | "syncing" | "failed";

export interface OfflineDraftRecord extends ComplaintDraftPayload {
  sync_status: OfflineDraftStatus;
  retry_count: number;
  last_error: string | null;
  user_email: string;
}

export interface OfflineBootstrapCache {
  token?: string;
  user?: UserPublic;
  langCode?: string;
  languages?: LanguageMeta[];
  bundle?: I18nBundle;
  wards?: Ward[];
  alerts?: PredictiveAlert[];
  complaints?: ComplaintItem[];
  rewardsProfile?: RewardsProfileResponse | null;
  highContrast?: boolean;
  largeText?: boolean;
  updatedAt?: string;
}

function hasIndexedDB(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (!hasIndexedDB()) {
      reject(new Error("IndexedDB unavailable"));
      return;
    }
    const request = window.indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_DRAFTS)) {
        db.createObjectStore(STORE_DRAFTS, { keyPath: "client_draft_id" });
      }
      if (!db.objectStoreNames.contains(STORE_CACHE)) {
        db.createObjectStore(STORE_CACHE, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error("Failed to open IndexedDB"));
  });
}

function readLocalFallback<T>(key: string, defaultValue: T): T {
  if (typeof window === "undefined") return defaultValue;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : defaultValue;
  } catch {
    return defaultValue;
  }
}

function writeLocalFallback<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export async function listOfflineDrafts(): Promise<OfflineDraftRecord[]> {
  if (!hasIndexedDB()) {
    return readLocalFallback<OfflineDraftRecord[]>(FALLBACK_DRAFTS_KEY, []);
  }
  try {
    const db = await openDatabase();
    return await new Promise<OfflineDraftRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_DRAFTS, "readonly");
      const store = tx.objectStore(STORE_DRAFTS);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as OfflineDraftRecord[]) || [];
        items.sort((a, b) => b.created_offline_at.localeCompare(a.created_offline_at));
        resolve(items);
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return readLocalFallback<OfflineDraftRecord[]>(FALLBACK_DRAFTS_KEY, []);
  }
}

export async function saveOfflineDraft(draft: OfflineDraftRecord): Promise<void> {
  if (!hasIndexedDB()) {
    const existing = readLocalFallback<OfflineDraftRecord[]>(FALLBACK_DRAFTS_KEY, []);
    const filtered = existing.filter((d) => d.client_draft_id !== draft.client_draft_id);
    writeLocalFallback(FALLBACK_DRAFTS_KEY, [draft, ...filtered]);
    return;
  }
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DRAFTS, "readwrite");
      tx.objectStore(STORE_DRAFTS).put(draft);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const existing = readLocalFallback<OfflineDraftRecord[]>(FALLBACK_DRAFTS_KEY, []);
    const filtered = existing.filter((d) => d.client_draft_id !== draft.client_draft_id);
    writeLocalFallback(FALLBACK_DRAFTS_KEY, [draft, ...filtered]);
  }
}

export async function removeOfflineDraft(clientDraftId: string): Promise<void> {
  if (!hasIndexedDB()) {
    const existing = readLocalFallback<OfflineDraftRecord[]>(FALLBACK_DRAFTS_KEY, []);
    writeLocalFallback(
      FALLBACK_DRAFTS_KEY,
      existing.filter((d) => d.client_draft_id !== clientDraftId)
    );
    return;
  }
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_DRAFTS, "readwrite");
      tx.objectStore(STORE_DRAFTS).delete(clientDraftId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    const existing = readLocalFallback<OfflineDraftRecord[]>(FALLBACK_DRAFTS_KEY, []);
    writeLocalFallback(
      FALLBACK_DRAFTS_KEY,
      existing.filter((d) => d.client_draft_id !== clientDraftId)
    );
  }
}

export async function loadBootstrapCache(): Promise<OfflineBootstrapCache> {
  if (!hasIndexedDB()) {
    return readLocalFallback<OfflineBootstrapCache>(FALLBACK_CACHE_KEY, {});
  }
  try {
    const db = await openDatabase();
    return await new Promise<OfflineBootstrapCache>((resolve) => {
      const tx = db.transaction(STORE_CACHE, "readonly");
      const req = tx.objectStore(STORE_CACHE).get("bootstrap");
      req.onsuccess = () => {
        const record = req.result as { key: string; value: OfflineBootstrapCache } | undefined;
        resolve(record?.value || {});
      };
      req.onerror = () => resolve({});
    });
  } catch {
    return readLocalFallback<OfflineBootstrapCache>(FALLBACK_CACHE_KEY, {});
  }
}

export async function saveBootstrapCache(patch: Partial<OfflineBootstrapCache>): Promise<void> {
  const current = await loadBootstrapCache();
  const next: OfflineBootstrapCache = {
    ...current,
    ...patch,
    updatedAt: new Date().toISOString(),
  };
  if (!hasIndexedDB()) {
    writeLocalFallback(FALLBACK_CACHE_KEY, next);
    return;
  }
  try {
    const db = await openDatabase();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_CACHE, "readwrite");
      tx.objectStore(STORE_CACHE).put({ key: "bootstrap", value: next });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    writeLocalFallback(FALLBACK_CACHE_KEY, next);
  }
}

export function createClientDraftId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `draft-${crypto.randomUUID()}`;
  }
  return `draft-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

export function findNearestWardLocal(
  wards: Ward[],
  lat: number,
  lng: number
): Ward | null {
  if (!wards.length) return null;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const distKm = (w: Ward) => {
    const dLat = toRad(w.center_lat - lat);
    const dLng = toRad(w.center_lng - lng);
    const a =
      Math.sin(dLat / 2) ** 2 +
      Math.cos(toRad(lat)) * Math.cos(toRad(w.center_lat)) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  };
  return wards.reduce((best, item) => (distKm(item) < distKm(best) ? item : best), wards[0]);
}
