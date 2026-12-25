/**
 * Robust IndexedDB Storage Engine for Zero-Latency Local Operations
 * Provides safe, asynchronous, persistent storage in the browser.
 */

import { ARCHITECTURE_DB_CONFIG } from "../architecture/dbSchema";

const DB_NAME = ARCHITECTURE_DB_CONFIG.name;
const DB_VERSION = ARCHITECTURE_DB_CONFIG.version;
const STORE_OPERATIONS = ARCHITECTURE_DB_CONFIG.stores.PENDING_OPERATIONS;
const STORE_SNAPSHOT = ARCHITECTURE_DB_CONFIG.stores.SYSTEM_SNAPSHOT;

interface OperationRecord {
  id: string;
  type: string;
  payload: any;
  timestamp: number;
}

let dbInstance: IDBDatabase | null = null;
let dbInitPromise: Promise<IDBDatabase | null> | null = null;

export async function openIndexedDB(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return null;
  }

  if (dbInstance) return dbInstance;
  if (dbInitPromise) return dbInitPromise;

  dbInitPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = (e: IDBVersionChangeEvent) => {
        const db = (e.target as IDBOpenDBRequest).result;
        const stores = ARCHITECTURE_DB_CONFIG.stores;

        if (!db.objectStoreNames.contains(stores.WAL)) {
          const s = db.createObjectStore(stores.WAL, { keyPath: "walId" });
          s.createIndex("status", "status", { unique: false });
          s.createIndex("idempotencyKey", "idempotencyKey", { unique: false });
        }
        if (!db.objectStoreNames.contains(stores.TOMBSTONES)) {
          const s = db.createObjectStore(stores.TOMBSTONES, { keyPath: "tombstoneId" });
          s.createIndex("entityId", "entityId", { unique: false });
        }
        if (!db.objectStoreNames.contains(stores.IDEMPOTENT_ATTENDANCE)) {
          db.createObjectStore(stores.IDEMPOTENT_ATTENDANCE, { keyPath: "attendanceKey" });
        }
        if (!db.objectStoreNames.contains(stores.FINANCIAL_LEDGER)) {
          const s = db.createObjectStore(stores.FINANCIAL_LEDGER, { keyPath: "transactionId" });
          s.createIndex("studentBarcode", "studentBarcode", { unique: false });
          s.createIndex("monthKey", "monthKey", { unique: false });
        }
        if (!db.objectStoreNames.contains(stores.PARENT_NOTIFICATION_QUEUE)) {
          db.createObjectStore(stores.PARENT_NOTIFICATION_QUEUE, { keyPath: "eventId" });
        }
        if (!db.objectStoreNames.contains(stores.IDEMPOTENCY_KEYS)) {
          db.createObjectStore(stores.IDEMPOTENCY_KEYS, { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains(stores.EMERGENCY_BACKUPS)) {
          db.createObjectStore(stores.EMERGENCY_BACKUPS, { keyPath: "backupId" });
        }
        if (!db.objectStoreNames.contains(stores.CLIENT_STATE)) {
          db.createObjectStore(stores.CLIENT_STATE, { keyPath: "key" });
        }
        if (!db.objectStoreNames.contains(stores.PENDING_OPERATIONS)) {
          db.createObjectStore(stores.PENDING_OPERATIONS, { keyPath: "id" });
        }
        if (!db.objectStoreNames.contains(stores.SYSTEM_SNAPSHOT)) {
          db.createObjectStore(stores.SYSTEM_SNAPSHOT, { keyPath: "key" });
        }
      };

      request.onsuccess = (e) => {
        dbInstance = (e.target as IDBOpenDBRequest).result;
        resolve(dbInstance);
      };

      request.onerror = (e) => {
        console.warn("IndexedDB open error:", e);
        dbInitPromise = null;
        resolve(null);
      };
    } catch (err) {
      console.warn("IndexedDB not supported or blocked:", err);
      dbInitPromise = null;
      resolve(null);
    }
  });

  return dbInitPromise;
}

/**
 * Save an operation to IndexedDB pending queue
 */
export async function saveOperationToIndexedDB(op: OperationRecord): Promise<void> {
  try {
    const db = await openIndexedDB();
    if (!db) return;

    const tx = db.transaction(STORE_OPERATIONS, "readwrite");
    const store = tx.objectStore(STORE_OPERATIONS);
    store.put(op);
  } catch (err) {
    // Non-fatal, LocalStorage handles synchronous fallback
  }
}

/**
 * Get all pending operations from IndexedDB
 */
export async function getPendingOperationsFromIndexedDB(): Promise<OperationRecord[]> {
  try {
    const db = await openIndexedDB();
    if (!db) return [];

    return new Promise<OperationRecord[]>((resolve) => {
      const tx = db.transaction(STORE_OPERATIONS, "readonly");
      const store = tx.objectStore(STORE_OPERATIONS);
      const req = store.getAll();

      req.onsuccess = () => {
        resolve(req.result || []);
      };
      req.onerror = () => {
        resolve([]);
      };
    });
  } catch {
    return [];
  }
}

/**
 * Delete specific operations from IndexedDB once committed to Firestore
 */
export async function removeOperationsFromIndexedDB(ids: string[]): Promise<void> {
  try {
    const db = await openIndexedDB();
    if (!db || ids.length === 0) return;

    const tx = db.transaction(STORE_OPERATIONS, "readwrite");
    const store = tx.objectStore(STORE_OPERATIONS);
    ids.forEach((id) => store.delete(id));
  } catch {
    // Non-fatal
  }
}

/**
 * Save system state snapshot to IndexedDB for large offline persistence
 */
export async function saveSnapshotToIndexedDB(key: string, data: any): Promise<void> {
  try {
    const db = await openIndexedDB();
    if (!db) return;

    const tx = db.transaction(STORE_SNAPSHOT, "readwrite");
    const store = tx.objectStore(STORE_SNAPSHOT);
    store.put({ key, data, updatedAt: Date.now() });
  } catch {
    // Non-fatal
  }
}

/**
 * Load system state snapshot from IndexedDB
 */
export async function loadSnapshotFromIndexedDB(key: string): Promise<any | null> {
  try {
    const db = await openIndexedDB();
    if (!db) return null;

    return new Promise<any>((resolve) => {
      const tx = db.transaction(STORE_SNAPSHOT, "readonly");
      const store = tx.objectStore(STORE_SNAPSHOT);
      const req = store.get(key);

      req.onsuccess = () => {
        if (!req.result) {
          resolve(null);
        } else if (req.result.data !== undefined) {
          resolve(req.result.data);
        } else {
          resolve(req.result);
        }
      };
      req.onerror = () => {
        resolve(null);
      };
    });
  } catch {
    return null;
  }
}
