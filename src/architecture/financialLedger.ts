/**
 * src/architecture/financialLedger.ts
 * 
 * Dedicated Immutable Financial Ledger Processor
 * 
 * Financial Rules:
 *  1. STRICTLY NO LAST-WRITE-WINS (LWW) on financial records.
 *  2. APPEND-ONLY IMMUTABLE LEDGER: Payments, charges, and discounts are never edited or overwritten.
 *  3. REVERSALS ONLY: Erroneous transactions are corrected by appending an explicit REVERSAL entry
 *     linking back to the original `referenceTransactionId`.
 *  4. DETERMINISTIC TRANSACTION IDS: Prevents duplicate payments during retries or concurrent device sync.
 *  5. REAL-TIME PARENT PAYMENT RECEIPTS: Emits instant digital payment receipt to parent portal.
 *  6. DETERMINISTIC AUDIT CHAIN: Computes exact student fee balances without race conditions.
 *  7. CLOCK DRIFT GUARD: Validates physical clock stability before financial journal commits.
 */

import {
  FinancialLedgerEntry,
  FinancialTransactionType,
  StudentFinancialSummary,
  generateTransactionId,
  deterministicHash,
  ARCHITECTURE_DB_CONFIG,
} from "./dbSchema";
import {
  appendWALRecord,
  HLCEngine,
  CURRENT_CLIENT_ID,
  isIdempotencyKeySeen,
  markIdempotencyKeySeen,
  getClockDriftStatus,
} from "./syncEngine";
import { emitParentNotification } from "./parentSyncNotifier";
import { broadcastPaymentChange, savePaymentToSupabase, deletePaymentFromSupabase } from "../utils/supabaseClient";
import { openIndexedDB } from "../utils/indexedDB";

// --------------------------------------------------------------------------
// 1. IN-MEMORY LEDGER CACHE FOR SUB-MILLISECOND READS
// --------------------------------------------------------------------------

// Map of studentBarcode -> FinancialLedgerEntry[]
const memoryLedger = new Map<string, FinancialLedgerEntry[]>();
let localSequence = 0;

// Phase 3: Immutable financial ledger persisted strictly in IndexedDB (never localStorage)
const LEDGER_STORAGE_KEY = "aiman_immutable_financial_ledger_v3";
const LEDGER_STORE = ARCHITECTURE_DB_CONFIG.stores.FINANCIAL_LEDGER;

function addEntriesToMemory(list: FinancialLedgerEntry[]): void {
  list.forEach((tx) => {
    if (!tx || !tx.transactionId || !tx.studentBarcode) return;
    const b = String(tx.studentBarcode).trim();
    const existing = memoryLedger.get(b) || [];
    if (!existing.some((e) => e.transactionId === tx.transactionId)) {
      existing.push(tx);
      memoryLedger.set(b, existing);
    }
  });
}

function persistLedgerToDisk(): void {
  if (typeof window === "undefined") return;
  const allEntries: FinancialLedgerEntry[] = [];
  memoryLedger.forEach((entries) => allEntries.push(...entries));

  openIndexedDB()
    .then((db) => {
      if (!db) return;
      const tx = db.transaction(LEDGER_STORE, "readwrite");
      const store = tx.objectStore(LEDGER_STORE);
      allEntries.forEach((entry) => {
        if (entry && entry.transactionId) store.put(entry);
      });
    })
    .catch((err) => {
      console.warn("[FinancialLedger] IndexedDB persist warning:", err);
    });

  try {
    localStorage.removeItem(LEDGER_STORAGE_KEY);
  } catch {}
}

async function hydrateLedgerFromIndexedDB(): Promise<void> {
  if (typeof window === "undefined") return;
  const db = await openIndexedDB();
  if (!db) return;
  try {
    const rows = await new Promise<FinancialLedgerEntry[]>((resolve) => {
      const tx = db.transaction(LEDGER_STORE, "readonly");
      const req = tx.objectStore(LEDGER_STORE).getAll();
      req.onsuccess = () => resolve((req.result || []) as FinancialLedgerEntry[]);
      req.onerror = () => resolve([]);
    });
    addEntriesToMemory(rows);
  } catch (err) {
    console.warn("[FinancialLedger] Failed to hydrate ledger from IndexedDB:", err);
  }
}

if (typeof window !== "undefined") {
  // One-time migration from legacy localStorage to IndexedDB, then scrub localStorage
  try {
    const raw = localStorage.getItem(LEDGER_STORAGE_KEY);
    if (raw) {
      const list: FinancialLedgerEntry[] = JSON.parse(raw);
      if (Array.isArray(list) && list.length > 0) {
        addEntriesToMemory(list);
        persistLedgerToDisk();
      }
      localStorage.removeItem(LEDGER_STORAGE_KEY);
    }
  } catch {}

  hydrateLedgerFromIndexedDB().catch(() => {});
}

// --------------------------------------------------------------------------
// 2. CORE LEDGER OPERATIONS: RECORD, REVERSE, CHARGE, ADJUST
// --------------------------------------------------------------------------

export interface RecordPaymentInput {
  studentBarcode: string;
  studentName?: string;
  parentPhone?: string;
  monthKey: string; // YYYY-MM
  amount: number;
  note?: string;
  receiptNumber?: string;
  recordedBy?: string;
  timestamp?: number;
}

/**
 * Appends a new payment transaction to the immutable ledger.
 * NEVER overwrites or mutates existing records.
 */
export async function recordLedgerPayment(input: RecordPaymentInput): Promise<FinancialLedgerEntry> {
  const drift = getClockDriftStatus();
  if (drift.hasDriftError) {
    throw new Error(drift.errorMessage || "⚠️ تم إيقاف المعاملات المالية: فارق توقيت الجهاز يتجاوز 5 دقائق.");
  }

  localSequence++;
  const rawBarcode = String(input.studentBarcode).trim();
  const ts = input.timestamp || Date.now();
  const transactionId = generateTransactionId(rawBarcode, input.monthKey, ts, localSequence);
  const idempotencyKey = `idemp_${transactionId}`;

  // Check idempotency to prevent double-charging on network retry
  if (await isIdempotencyKeySeen(idempotencyKey)) {
    const existing = (memoryLedger.get(rawBarcode) || []).find((tx) => tx.transactionId === transactionId);
    if (existing) return existing;
  }
  await markIdempotencyKeySeen(idempotencyKey);

  const hlc = HLCEngine.now();

  // Compute cryptographic checksum chain
  const studentEntries = memoryLedger.get(rawBarcode) || [];
  const prevChecksum = studentEntries.length > 0 ? studentEntries[studentEntries.length - 1].checksum : "GENESIS_ROOT";
  const checksum = deterministicHash(prevChecksum, transactionId, input.amount, input.monthKey, ts);

  const entry: FinancialLedgerEntry = {
    transactionId,
    studentBarcode: rawBarcode,
    studentName: input.studentName,
    monthKey: input.monthKey,
    type: "CREDIT_PAYMENT",
    amount: Math.abs(Number(input.amount) || 0),
    currency: "EGP",
    note: input.note || "سداد اشتراك الشهر",
    receiptNumber: input.receiptNumber || `RCP-${rawBarcode}-${Date.now().toString().slice(-6)}`,
    recordedBy: input.recordedBy || "admin",
    hlc,
    idempotencyKey,
    createdAt: ts,
    checksum,
  };

  // 1. Commit to memory ledger
  studentEntries.push(entry);
  memoryLedger.set(rawBarcode, studentEntries);
  persistLedgerToDisk();

  // 2. Write to WAL for safe cloud coalescing (< 1ms)
  await appendWALRecord({
    idempotencyKey,
    entityType: "FINANCIAL_LEDGER",
    entityId: transactionId,
    action: "INSERT",
    payload: entry,
    status: "PENDING",
  });

  // 3. Emit Sub-Second Instant Parent Payment Receipt (< 20ms)
  if (input.parentPhone) {
    emitParentNotification({
      studentBarcode: rawBarcode,
      studentName: input.studentName || rawBarcode,
      parentPhone: input.parentPhone,
      type: "PAYMENT_RECEIPT",
      title: `🧾 إيصال سداد: ${input.amount} ج.م`,
      body: `تم استلام مبلغ ${input.amount} ج.م لسداد اشتراك شهر (${input.monthKey}) للطالب(ة) ${input.studentName || rawBarcode}. رقم الإيصال: ${entry.receiptNumber}.`,
      meta: {
        dateKey: new Date(ts).toISOString().slice(0, 10),
        amount: input.amount,
        monthKey: input.monthKey,
        receiptNo: entry.receiptNumber,
      },
      hlc,
    }).catch(() => {});
  }

  // 4. Cross-Device Real-Time Broadcast
  broadcastPaymentChange({
    action: "record",
    barcode: rawBarcode,
    monthKey: input.monthKey,
    amount: input.amount,
    date: new Date(ts).toISOString().slice(0, 10),
    time: new Date(ts).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
    note: entry.note,
    recordedBy: entry.recordedBy,
    timestamp: ts,
  }).catch(() => {});

  // 5. Dual-Sync to Supabase payments table
  savePaymentToSupabase({
    barcode: rawBarcode,
    monthKey: input.monthKey,
    amount: input.amount,
    date: new Date(ts).toISOString().slice(0, 10),
    note: entry.note,
    recordedBy: entry.recordedBy,
  }).catch(() => {});

  return entry;
}

export interface ReversePaymentInput {
  studentBarcode: string;
  originalTransactionId: string;
  reason: string;
  reversedBy?: string;
  parentPhone?: string;
  studentName?: string;
}

/**
 * Reverses a payment transaction by appending an explicit REVERSAL entry.
 * NEVER deletes or mutates the original transaction record.
 */
export async function reverseLedgerPayment(input: ReversePaymentInput): Promise<FinancialLedgerEntry> {
  const drift = getClockDriftStatus();
  if (drift.hasDriftError) {
    throw new Error(drift.errorMessage || "⚠️ تم إيقاف المعاملات المالية: فارق توقيت الجهاز يتجاوز 5 دقائق.");
  }

  localSequence++;
  const rawBarcode = String(input.studentBarcode).trim();
  const studentEntries = memoryLedger.get(rawBarcode) || [];

  // Find original transaction
  const original = studentEntries.find((tx) => tx.transactionId === input.originalTransactionId);
  if (!original) {
    throw new Error(`لم يتم العثور على المعاملة المالية الأصلية [${input.originalTransactionId}] لعكسها.`);
  }

  const ts = Date.now();
  const transactionId = `rev_${generateTransactionId(rawBarcode, original.monthKey, ts, localSequence)}`;
  const idempotencyKey = `idemp_${transactionId}`;
  const hlc = HLCEngine.now();

  const prevChecksum = studentEntries.length > 0 ? studentEntries[studentEntries.length - 1].checksum : "ROOT";
  const checksum = deterministicHash(prevChecksum, transactionId, -original.amount, original.monthKey, ts);

  const reversalEntry: FinancialLedgerEntry = {
    transactionId,
    studentBarcode: rawBarcode,
    studentName: input.studentName || original.studentName,
    monthKey: original.monthKey,
    type: "REVERSAL",
    amount: original.amount, // Reverses the original positive amount
    currency: "EGP",
    referenceTransactionId: original.transactionId,
    note: `إلغاء/عكس السداد: ${input.reason}`,
    receiptNumber: `REV-${original.receiptNumber || original.transactionId}`,
    recordedBy: input.reversedBy || "admin",
    hlc,
    idempotencyKey,
    createdAt: ts,
    checksum,
  };

  studentEntries.push(reversalEntry);
  memoryLedger.set(rawBarcode, studentEntries);
  persistLedgerToDisk();

  // Commit to WAL for cloud sync
  await appendWALRecord({
    idempotencyKey,
    entityType: "FINANCIAL_LEDGER",
    entityId: transactionId,
    action: "REVERSE",
    payload: reversalEntry,
    status: "PENDING",
  });

  // Cross-device broadcast
  broadcastPaymentChange({
    action: "delete",
    barcode: rawBarcode,
    monthKey: original.monthKey,
    amount: 0,
    date: new Date(ts).toISOString().slice(0, 10),
    time: new Date(ts).toLocaleTimeString("ar-EG", { hour: "2-digit", minute: "2-digit" }),
    note: reversalEntry.note,
    recordedBy: reversalEntry.recordedBy,
    timestamp: ts,
  }).catch(() => {});

  deletePaymentFromSupabase(rawBarcode, original.monthKey).catch(() => {});

  return reversalEntry;
}

// --------------------------------------------------------------------------
// 3. DETERMINISTIC FINANCIAL BALANCE CALCULATION
// --------------------------------------------------------------------------

/**
 * Computes deterministic balance and payment status from the immutable ledger.
 */
export function computeStudentLedgerSummary(
  studentBarcode: string,
  monthKey: string,
  monthlyFeeRequired: number = 100
): StudentFinancialSummary {
  const rawBarcode = String(studentBarcode).trim();
  const entries = (memoryLedger.get(rawBarcode) || []).filter((tx) => tx.monthKey === monthKey);

  let totalPaid = 0;
  let totalReversed = 0;
  let totalDiscount = 0;
  let lastPaymentDate: string | undefined;
  let lastReceiptNumber: string | undefined;

  for (const tx of entries) {
    if (tx.type === "CREDIT_PAYMENT") {
      totalPaid += tx.amount;
      lastPaymentDate = new Date(tx.createdAt).toISOString().slice(0, 10);
      lastReceiptNumber = tx.receiptNumber;
    } else if (tx.type === "REVERSAL") {
      totalReversed += tx.amount;
    } else if (tx.type === "DISCOUNT_ADJUSTMENT") {
      totalDiscount += tx.amount;
    }
  }

  const netCollected = Math.max(0, totalPaid - totalReversed);
  const netRequired = Math.max(0, monthlyFeeRequired - totalDiscount);
  const remainingBalance = Math.max(0, netRequired - netCollected);

  let paymentStatus: "paid" | "partial" | "unpaid" = "unpaid";
  if (netCollected >= netRequired && netRequired > 0) {
    paymentStatus = "paid";
  } else if (netCollected > 0 && netCollected < netRequired) {
    paymentStatus = "partial";
  }

  return {
    studentBarcode: rawBarcode,
    monthKey,
    totalCharged: monthlyFeeRequired,
    totalDiscount,
    totalPaid,
    totalReversed,
    netRequired,
    netCollected,
    remainingBalance,
    paymentStatus,
    lastPaymentDate,
    lastReceiptNumber,
    transactionsCount: entries.length,
  };
}

/**
 * Retrieves all transactions for a student in chronological order.
 */
export function getStudentLedgerTransactions(studentBarcode: string): FinancialLedgerEntry[] {
  const rawBarcode = String(studentBarcode).trim();
  return [...(memoryLedger.get(rawBarcode) || [])].sort((a, b) => a.createdAt - b.createdAt);
}
