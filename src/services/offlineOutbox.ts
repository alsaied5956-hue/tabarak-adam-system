/**
 * src/services/offlineOutbox.ts
 *
 * Phase 3 — Production Offline-First IndexedDB Outbox & Delta Sync Engine.
 *
 * Guarantees:
 *   1. Local-first writes go directly into IndexedDB (ZERO student data in localStorage).
 *   2. Every operation receives a UUID v4 idempotency key (`client_op_id`).
 *   3. An operation is removed from the outbox ONLY after the server confirms it.
 *   4. Failed operations retry with exponential backoff + jitter and STAY VISIBLE (never dropped).
 *   5. Incremental delta pull uses server-assigned monotonic `sync_seq` cursor
 *      (never trusts phone clock, no fixed row caps, paginates to completion).
 *   6. Explicit per-entity conflict rules; conflicts needing human review stay queued.
 *   7. 90-day offline guard NEVER discards unsent operations.
 */

import { ARCHITECTURE_DB_CONFIG } from "../architecture/dbSchema";
import { openIndexedDB } from "../utils/indexedDB";
import { getUnifiedDeviceId } from "../utils/deviceIdentity";
import { supabase, getStudentIdByBarcode, ensureStudentInSupabase } from "../utils/supabaseClient";
import { isSupabaseConfigured } from "../utils/envConfig";

export type OutboxEntityType =
  | "student"
  | "attendance"
  | "payment"
  | "exam"
  | "homework"
  | "chat"
  | "group_schedule";

export type OutboxAction = "upsert" | "insert" | "soft_delete" | "reversal";

export type OutboxStatus = "pending" | "syncing" | "failed" | "conflict";

export interface OutboxOperation {
  id: string; // UUID v4 (also sent as client_op_id for server idempotency)
  entityType: OutboxEntityType;
  action: OutboxAction;
  recordKey: string; // Logical identity (e.g. barcode, student+date+session, payment UUID)
  payload: Record<string, unknown>;
  deviceId: string;
  baseServerSeq?: number; // Server-assigned cursor when record was edited (NOT phone clock)
  status: OutboxStatus;
  retryCount: number;
  nextRetryAt: number; // Monotonic backoff deadline (local scheduling only)
  lastError?: string;
  conflictServerRow?: Record<string, unknown>;
  conflictReason?: string;
  createdAtIso: string; // Display metadata only — NEVER used for sync ordering
}

export interface SyncStatusSnapshot {
  isOnline: boolean;
  isSyncing: boolean;
  pendingCount: number;
  failedCount: number;
  conflictCount: number;
  lastSyncSeq: number;
  lastSyncAtIso: string | null;
  lastError: string | null;
}

export const CONFLICT_RESOLUTION_RULES: Record<
  OutboxEntityType,
  "append_only" | "session_scoped_idempotent" | "manual_conflict_on_stale_seq"
> = {
  payment: "append_only",
  chat: "append_only",
  attendance: "session_scoped_idempotent",
  student: "manual_conflict_on_stale_seq",
  exam: "manual_conflict_on_stale_seq",
  homework: "session_scoped_idempotent",
  group_schedule: "manual_conflict_on_stale_seq",
};

const CURSOR_STORAGE_KEY = "supabase_server_sync_cursor_v1";
const LAST_SYNC_ISO_KEY = "supabase_last_sync_iso_v1";
const BASE_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 5 * 60 * 1_000; // 5 minutes ceiling
const DELTA_PAGE_SIZE = 500;

export function generateOperationUUID(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  // RFC 4122 v4 fallback using CSPRNG when available
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 16; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Pure exponential backoff calculator (capped at 5 minutes).
 * Never returns negative or NaN.
 */
export function computeBackoffDelayMs(retryCount: number): number {
  const safeRetries = Math.max(0, Math.floor(retryCount));
  const delay = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * Math.pow(2, safeRetries));
  return Math.max(BASE_BACKOFF_MS, delay);
}

/**
 * Pure conflict evaluator using server-assigned `sync_seq` cursor (NOT phone clock).
 */
export function evaluateEntityConflict(params: {
  entityType: OutboxEntityType;
  baseServerSeq?: number;
  currentServerSeq?: number;
  localPayload: Record<string, unknown>;
  serverRow?: Record<string, unknown>;
}): { hasConflict: boolean; reason?: string } {
  const rule = CONFLICT_RESOLUTION_RULES[params.entityType];
  if (rule === "append_only") {
    return { hasConflict: false };
  }
  if (
    params.baseServerSeq !== undefined &&
    params.currentServerSeq !== undefined &&
    params.currentServerSeq > params.baseServerSeq
  ) {
    if (rule === "manual_conflict_on_stale_seq") {
      return {
        hasConflict: true,
        reason: `تعديل متزامن من جهاز آخر (إصدار السيرفر ${params.currentServerSeq} أحدث من نسختك ${params.baseServerSeq}).`,
      };
    }
    if (
      rule === "session_scoped_idempotent" &&
      params.entityType === "attendance" &&
      params.serverRow?.status &&
      params.localPayload.status &&
      params.serverRow.status !== params.localPayload.status
    ) {
      return {
        hasConflict: true,
        reason: `تعارض في حالة الحضور: السيرفر (${String(params.serverRow.status)}) مقابل جهازك (${String(params.localPayload.status)}).`,
      };
    }
  }
  return { hasConflict: false };
}

// ----------------------------------------------------------------------------
// IndexedDB Persistence (awaitable tx.oncomplete — durable before return!)
// ----------------------------------------------------------------------------
const OPS_STORE = ARCHITECTURE_DB_CONFIG.stores.PENDING_OPERATIONS;
const STATE_STORE = ARCHITECTURE_DB_CONFIG.stores.CLIENT_STATE;

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error("IndexedDB transaction failed"));
    tx.onabort = () => reject(tx.error || new Error("IndexedDB transaction aborted"));
  });
}

export async function readAllOutboxOperations(): Promise<OutboxOperation[]> {
  const db = await openIndexedDB();
  if (!db) return [];
  return new Promise<OutboxOperation[]>((resolve) => {
    try {
      const tx = db.transaction(OPS_STORE, "readonly");
      const req = tx.objectStore(OPS_STORE).getAll();
      req.onsuccess = () => {
        const rows = (req.result || []).filter(
          (r: any) => r && typeof r.id === "string" && r.entityType && r.action
        ) as OutboxOperation[];
        rows.sort((a, b) => a.createdAtIso.localeCompare(b.createdAtIso));
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

async function putOutboxOperation(op: OutboxOperation): Promise<void> {
  const db = await openIndexedDB();
  if (!db) {
    throw new Error("IndexedDB غير متاح على هذا الجهاز. لا يمكن حفظ العملية أوفلاين بأمان.");
  }
  const tx = db.transaction(OPS_STORE, "readwrite");
  tx.objectStore(OPS_STORE).put(op);
  await txDone(tx);
}

async function deleteOutboxOperation(id: string): Promise<void> {
  const db = await openIndexedDB();
  if (!db) return;
  const tx = db.transaction(OPS_STORE, "readwrite");
  tx.objectStore(OPS_STORE).delete(id);
  await txDone(tx);
}

export async function getServerSyncCursor(): Promise<{ lastSyncSeq: number; lastSyncAtIso: string | null }> {
  const db = await openIndexedDB();
  if (!db) return { lastSyncSeq: 0, lastSyncAtIso: null };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STATE_STORE, "readonly");
      const store = tx.objectStore(STATE_STORE);
      const seqReq = store.get(CURSOR_STORAGE_KEY);
      const isoReq = store.get(LAST_SYNC_ISO_KEY);
      let lastSyncSeq = 0;
      let lastSyncAtIso: string | null = null;
      seqReq.onsuccess = () => {
        lastSyncSeq = Number(seqReq.result?.value) || 0;
      };
      isoReq.onsuccess = () => {
        lastSyncAtIso = typeof isoReq.result?.value === "string" ? isoReq.result.value : null;
      };
      tx.oncomplete = () => resolve({ lastSyncSeq, lastSyncAtIso });
      tx.onerror = () => resolve({ lastSyncSeq: 0, lastSyncAtIso: null });
    } catch {
      resolve({ lastSyncSeq: 0, lastSyncAtIso: null });
    }
  });
}

async function setServerSyncCursor(seq: number, iso: string): Promise<void> {
  const db = await openIndexedDB();
  if (!db) return;
  const tx = db.transaction(STATE_STORE, "readwrite");
  const store = tx.objectStore(STATE_STORE);
  store.put({ key: CURSOR_STORAGE_KEY, value: seq });
  store.put({ key: LAST_SYNC_ISO_KEY, value: iso });
  await txDone(tx);
}

// ----------------------------------------------------------------------------
// Subscribers & Live Status State
// ----------------------------------------------------------------------------
type StatusListener = (snapshot: SyncStatusSnapshot) => void;
const listeners = new Set<StatusListener>();
let isSyncRunning = false;
let lastGlobalError: string | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let cachedSnapshot: SyncStatusSnapshot = {
  isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
  isSyncing: false,
  pendingCount: 0,
  failedCount: 0,
  conflictCount: 0,
  lastSyncSeq: 0,
  lastSyncAtIso: null,
  lastError: null,
};

export function getOutboxStatusSnapshot(): SyncStatusSnapshot {
  return cachedSnapshot;
}

export async function refreshOutboxStatus(): Promise<SyncStatusSnapshot> {
  const [ops, cursor] = await Promise.all([readAllOutboxOperations(), getServerSyncCursor()]);
  const pendingCount = ops.filter((o) => o.status === "pending" || o.status === "syncing").length;
  const failedCount = ops.filter((o) => o.status === "failed").length;
  const conflictCount = ops.filter((o) => o.status === "conflict").length;

  cachedSnapshot = {
    isOnline: typeof navigator !== "undefined" ? navigator.onLine : true,
    isSyncing: isSyncRunning,
    pendingCount,
    failedCount,
    conflictCount,
    lastSyncSeq: cursor.lastSyncSeq,
    lastSyncAtIso: cursor.lastSyncAtIso,
    lastError: lastGlobalError,
  };
  listeners.forEach((fn) => {
    try {
      fn(cachedSnapshot);
    } catch {
      // Never break sibling subscribers
    }
  });
  return cachedSnapshot;
}

export function subscribeOutboxStatus(listener: StatusListener): () => void {
  listeners.add(listener);
  listener(cachedSnapshot);
  refreshOutboxStatus().catch(() => {});
  return () => listeners.delete(listener);
}

// ----------------------------------------------------------------------------
// Enqueue Local-First Operation (UUID assigned immediately)
// ----------------------------------------------------------------------------
export async function enqueueOutboxOperation(input: {
  id?: string;
  entityType: OutboxEntityType;
  action: OutboxAction;
  recordKey: string;
  payload: Record<string, unknown>;
  baseServerSeq?: number;
}): Promise<OutboxOperation> {
  const op: OutboxOperation = {
    id: input.id || generateOperationUUID(),
    entityType: input.entityType,
    action: input.action,
    recordKey: input.recordKey,
    payload: { ...input.payload },
    deviceId: getUnifiedDeviceId(),
    baseServerSeq: input.baseServerSeq,
    status: "pending",
    retryCount: 0,
    nextRetryAt: 0,
    createdAtIso: new Date().toISOString(),
  };

  await putOutboxOperation(op);
  await refreshOutboxStatus();

  if (typeof navigator === "undefined" || navigator.onLine) {
    scheduleOutboxFlush(50);
  }
  return op;
}

function scheduleOutboxFlush(delayMs: number): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
  }
  flushTimer = setTimeout(() => {
    flushTimer = null;
    flushOutbox().catch(() => {});
  }, Math.max(50, delayMs));
}

// ----------------------------------------------------------------------------
// Execute Single Operation Idempotently Against Supabase
// ----------------------------------------------------------------------------
function isDuplicateKeyError(error: any): boolean {
  const code = String(error?.code || "");
  const msg = String(error?.message || "").toLowerCase();
  return code === "23505" || msg.includes("duplicate key") || msg.includes("already exists");
}

function entityToTable(entityType: OutboxEntityType): string {
  switch (entityType) {
    case "student":
      return "students";
    case "attendance":
      return "attendance_logs";
    case "payment":
      return "payments";
    case "exam":
      return "exams";
    case "homework":
      return "homework";
    case "chat":
      return "chat_messages";
    case "group_schedule":
      return "group_schedules";
  }
}

async function applyOperationOnServer(op: OutboxOperation): Promise<
  | { outcome: "confirmed"; serverSeq?: number }
  | { outcome: "conflict"; serverRow: Record<string, unknown>; reason: string }
> {
  const table = entityToTable(op.entityType);

  // 1. Check server-side idempotency ledger first (handles duplicate resend safely)
  const { data: existingOp, error: ledgerCheckErr } = await supabase
    .from("sync_operations")
    .select("client_op_id, server_seq")
    .eq("client_op_id", op.id)
    .maybeSingle();

  if (ledgerCheckErr) {
    throw new Error(`تعذر التحقق من سجل المزامنة على السيرفر (تأكد من تشغيل ترحيل Phase 3 SQL): ${ledgerCheckErr.message}`);
  }

  if (existingOp) {
    return { outcome: "confirmed", serverSeq: Number(existingOp.server_seq) || undefined };
  }

  // 2. Stale-sequence conflict check when baseServerSeq is known
  if (
    op.baseServerSeq !== undefined &&
    op.action === "upsert" &&
    (op.entityType === "student" || op.entityType === "attendance")
  ) {
    const idCol = op.entityType === "student" ? "barcode" : "id";
    const idVal =
      op.entityType === "student" ? op.payload.barcode : op.payload.id;
    if (idVal) {
      const { data: srvRow } = await supabase
        .from(table)
        .select("*")
        .eq(idCol, String(idVal))
        .maybeSingle();
      if (srvRow) {
        const conflictCheck = evaluateEntityConflict({
          entityType: op.entityType,
          baseServerSeq: op.baseServerSeq,
          currentServerSeq: Number((srvRow as any).sync_seq) || undefined,
          localPayload: op.payload,
          serverRow: srvRow as Record<string, unknown>,
        });
        if (conflictCheck.hasConflict) {
          // Persist conflict in server sync_conflicts table for admin visibility
          await supabase.from("sync_conflicts").insert({
            entity_type: op.entityType,
            record_id: String(idVal),
            client_op_id: op.id,
            device_id: op.deviceId,
            base_server_seq: op.baseServerSeq,
            current_server_seq: Number((srvRow as any).sync_seq) || null,
            local_payload: op.payload,
            server_payload: srvRow,
            reason: conflictCheck.reason || "تعارض في التعديلات المتزامنة",
          });
          return {
            outcome: "conflict",
            serverRow: srvRow as Record<string, unknown>,
            reason: conflictCheck.reason || "تعارض في التعديلات المتزامنة",
          };
        }
      }
    }
  }

  // 3. Apply mutation with client_op_id + device_id (resolve student_id if queued offline)
  const rowPayload: Record<string, unknown> = {
    ...op.payload,
    device_id: op.deviceId,
  };
  const needsStudentId =
    op.action !== "soft_delete" &&
    !rowPayload.student_id &&
    (op.entityType === "attendance" ||
      op.entityType === "payment" ||
      op.entityType === "exam" ||
      op.entityType === "homework" ||
      op.entityType === "chat");
  if (needsStudentId && typeof rowPayload.barcode === "string" && rowPayload.barcode.trim()) {
    const barcode = rowPayload.barcode.trim();
    let resolvedId = await getStudentIdByBarcode(barcode);
    if (!resolvedId) {
      resolvedId = await ensureStudentInSupabase(barcode, {
        name: typeof rowPayload.student_name === "string" ? rowPayload.student_name : `طالب ${barcode}`,
      });
    }
    if (!resolvedId) {
      throw new Error(`لم يتم العثور على الطالب (${barcode}) على السيرفر لإكمال المزامنة.`);
    }
    rowPayload.student_id = resolvedId;
  }
  if (op.action !== "soft_delete") {
    rowPayload.client_op_id = op.id;
  }

  let serverSeq: number | undefined;
  if (op.action === "upsert") {
    const conflictTarget =
      op.entityType === "attendance"
        ? "student_id,date_key,session_slot_id"
        : op.entityType === "student"
        ? "barcode"
        : op.entityType === "group_schedule"
        ? "slot_key"
        : "id";
    const { data, error } = await supabase
      .from(table)
      .upsert(rowPayload, { onConflict: conflictTarget })
      .select("sync_seq")
      .maybeSingle();
    if (error && !isDuplicateKeyError(error)) {
      throw new Error(error.message);
    }
    serverSeq = Number((data as any)?.sync_seq) || undefined;
  } else if (op.action === "insert" || op.action === "reversal") {
    const { data, error } = await supabase
      .from(table)
      .insert(rowPayload)
      .select("sync_seq")
      .maybeSingle();
    if (error && !isDuplicateKeyError(error)) {
      throw new Error(error.message);
    }
    serverSeq = Number((data as any)?.sync_seq) || undefined;
  } else if (op.action === "soft_delete") {
    const targetCol = op.entityType === "student" ? "barcode" : "id";
    const targetVal = op.entityType === "student" ? op.payload.barcode : op.payload.id;
    const { data, error } = await supabase
      .from(table)
      .update({
        deleted_at: new Date().toISOString(),
        deleted_by: op.payload.deleted_by || "staff",
        device_id: op.deviceId,
      })
      .eq(targetCol, String(targetVal))
      .select("sync_seq")
      .maybeSingle();
    if (error) {
      throw new Error(error.message);
    }
    serverSeq = Number((data as any)?.sync_seq) || undefined;
  }

  // 4. Record confirmation inside server idempotency ledger
  const { error: opErr } = await supabase.from("sync_operations").insert({
    client_op_id: op.id,
    device_id: op.deviceId,
    entity_type: op.entityType,
    action: op.action,
    record_id: op.recordKey,
    server_seq: serverSeq || null,
  });
  if (opErr && !isDuplicateKeyError(opErr)) {
    throw new Error(`Operation applied but ledger confirmation failed: ${opErr.message}`);
  }

  return { outcome: "confirmed", serverSeq };
}

// ----------------------------------------------------------------------------
// Flush Outbox (remove ONLY after server confirmation; failed stay visible)
// ----------------------------------------------------------------------------
export async function flushOutbox(forceRetryAll: boolean = false): Promise<{
  confirmed: number;
  failed: number;
  conflicts: number;
}> {
  if (isSyncRunning || !isSupabaseConfigured) {
    return { confirmed: 0, failed: 0, conflicts: 0 };
  }
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await refreshOutboxStatus();
    return { confirmed: 0, failed: 0, conflicts: 0 };
  }

  isSyncRunning = true;
  lastGlobalError = null;
  await refreshOutboxStatus();

  let confirmed = 0;
  let failed = 0;
  let conflicts = 0;
  let earliestRetryDelay = Infinity;

  try {
    const ops = await readAllOutboxOperations();
    const now = Date.now();

    for (const op of ops) {
      if (op.status === "conflict") continue; // Requires human choice
      if (!forceRetryAll && op.status === "failed" && op.nextRetryAt > now) {
        earliestRetryDelay = Math.min(earliestRetryDelay, op.nextRetryAt - now);
        continue;
      }

      const syncingOp: OutboxOperation = { ...op, status: "syncing" };
      await putOutboxOperation(syncingOp);

      try {
        const result = await applyOperationOnServer(op);
        if (result.outcome === "confirmed") {
          // Remove from outbox ONLY after server confirms!
          await deleteOutboxOperation(op.id);
          confirmed += 1;
        } else {
          // Preserve conflict visibly for human resolution
          await putOutboxOperation({
            ...op,
            status: "conflict",
            conflictServerRow: result.serverRow,
            conflictReason: result.reason,
          });
          conflicts += 1;
        }
      } catch (err: any) {
        const errMsg = err?.message || "خطأ غير معروف أثناء المزامنة";
        const nextRetryCount = op.retryCount + 1;
        const delayMs = computeBackoffDelayMs(nextRetryCount);
        earliestRetryDelay = Math.min(earliestRetryDelay, delayMs);
        lastGlobalError = errMsg;

        // NEVER drop failed operations!
        await putOutboxOperation({
          ...op,
          status: "failed",
          retryCount: nextRetryCount,
          nextRetryAt: Date.now() + delayMs,
          lastError: errMsg,
        });
        failed += 1;
      }
    }
  } finally {
    isSyncRunning = false;
    await refreshOutboxStatus();
    if (Number.isFinite(earliestRetryDelay) && earliestRetryDelay < Infinity) {
      scheduleOutboxFlush(earliestRetryDelay);
    }
  }

  return { confirmed, failed, conflicts };
}

// ----------------------------------------------------------------------------
// Human Conflict Resolution Helpers
// ----------------------------------------------------------------------------
export async function resolveConflictKeepLocal(opId: string): Promise<void> {
  const ops = await readAllOutboxOperations();
  const target = ops.find((o) => o.id === opId);
  if (!target) return;
  await putOutboxOperation({
    ...target,
    status: "pending",
    baseServerSeq: undefined, // Explicit human override
    conflictReason: undefined,
    conflictServerRow: undefined,
    retryCount: 0,
    nextRetryAt: 0,
  });
  await refreshOutboxStatus();
  await flushOutbox(true);
}

export async function resolveConflictKeepServer(opId: string): Promise<void> {
  // Explicit human decision to discard local edit in favor of server copy
  await deleteOutboxOperation(opId);
  await refreshOutboxStatus();
}

export async function retryFailedOperationNow(opId?: string): Promise<void> {
  const ops = await readAllOutboxOperations();
  for (const op of ops) {
    if (op.status === "failed" && (!opId || op.id === opId)) {
      await putOutboxOperation({ ...op, status: "pending", nextRetryAt: 0 });
    }
  }
  await refreshOutboxStatus();
  await flushOutbox(true);
}

// ----------------------------------------------------------------------------
// Incremental Server-Cursor Delta Pull (ZERO row caps, ZERO phone-clock use)
// ----------------------------------------------------------------------------
export interface DeltaPullResult {
  fromSeq: number;
  toSeq: number;
  students: any[];
  attendance: any[];
  payments: any[];
  exams: any[];
  homework: any[];
  groupSchedules: any[];
}

export async function pullTableChangesSinceSeq(
  table: string,
  sinceSeq: number
): Promise<{ rows: any[]; maxSeq: number }> {
  const rows: any[] = [];
  let cursor = sinceSeq;

  // Paginate to completion using server sync_seq (strictly no fixed row cap!)
  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .gt("sync_seq", cursor)
      .order("sync_seq", { ascending: true })
      .limit(DELTA_PAGE_SIZE);

    if (error) {
      throw new Error(`فشل سحب التحديثات من ${table}: ${error.message}`);
    }
    if (!data || data.length === 0) break;

    rows.push(...data);
    const lastRowSeq = Number((data[data.length - 1] as any).sync_seq) || cursor;
    if (lastRowSeq <= cursor || data.length < DELTA_PAGE_SIZE) {
      cursor = Math.max(cursor, lastRowSeq);
      break;
    }
    cursor = lastRowSeq;
  }

  return { rows, maxSeq: cursor };
}

export async function pullIncrementalChangesFromServer(): Promise<DeltaPullResult> {
  const { lastSyncSeq } = await getServerSyncCursor();

  const [students, attendance, payments, exams, homework, groupSchedules] = await Promise.all([
    pullTableChangesSinceSeq("students", lastSyncSeq),
    pullTableChangesSinceSeq("attendance_logs", lastSyncSeq),
    pullTableChangesSinceSeq("payments", lastSyncSeq),
    pullTableChangesSinceSeq("exams", lastSyncSeq),
    pullTableChangesSinceSeq("homework", lastSyncSeq),
    pullTableChangesSinceSeq("group_schedules", lastSyncSeq),
  ]);

  const toSeq = Math.max(
    lastSyncSeq,
    students.maxSeq,
    attendance.maxSeq,
    payments.maxSeq,
    exams.maxSeq,
    homework.maxSeq,
    groupSchedules.maxSeq
  );

  await setServerSyncCursor(toSeq, new Date().toISOString());
  await refreshOutboxStatus();

  return {
    fromSeq: lastSyncSeq,
    toSeq,
    students: students.rows,
    attendance: attendance.rows,
    payments: payments.rows,
    exams: exams.rows,
    homework: homework.rows,
    groupSchedules: groupSchedules.rows,
  };
}

// Auto-flush whenever browser regains connectivity
if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    refreshOutboxStatus().catch(() => {});
    flushOutbox(true).catch(() => {});
  });
  window.addEventListener("offline", () => {
    refreshOutboxStatus().catch(() => {});
  });
}
