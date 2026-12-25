/**
 * src/utils/backupExporter.ts
 *
 * Phase 4 — Browser Admin Backup Exporter & Verifier (100% Free, Zero Backend Required).
 *   - Paginates every Supabase table to completion (500 rows/page, ZERO fixed row caps).
 *   - Builds a canonical SHA-256 integrity manifest per table.
 *   - Encrypts backups with Web Crypto AES-256-GCM + PBKDF2 (200,000 iterations).
 *   - Verifies backup files read-only (tamper detection, hash check, duplicates, orphan FKs).
 *   - NEVER stores passphrases or secrets, and NEVER overwrites live data.
 */

import { supabase } from "./supabaseClient";
import { isSupabaseConfigured } from "./envConfig";

export const CORE_BACKUP_TABLES = [
  "students",
  "attendance_logs",
  "payments",
  "exams",
  "homework",
  "group_schedules",
  "chat_messages",
] as const;

export const BROWSER_BACKUP_MAGIC = "MS_EMAN_BROWSER_ENC_V1";
const PAGE_SIZE = 500;
const PBKDF2_ITERATIONS = 200_000;

export interface BackupManifest {
  version: number;
  createdAtIso: string;
  totalRows: number;
  rowCounts: Record<string, number>;
  tableHashes: Record<string, string>;
}

export interface PlainBackupPayload {
  manifest: BackupManifest;
  tables: Record<string, Record<string, unknown>[]>;
}

export interface EncryptedBackupEnvelope {
  magic: string;
  version: number;
  kdf: "pbkdf2-sha256";
  iterations: number;
  algorithm: "aes-256-gcm";
  createdAtIso: string;
  saltB64: string;
  ivB64: string;
  ciphertextB64: string;
  plaintextSha256: string;
}

export interface BackupVerificationReport {
  ok: boolean;
  wasEncrypted: boolean;
  errors: string[];
  warnings: string[];
  rowCounts: Record<string, number>;
  totalRows: number;
  createdAtIso?: string;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function sha256Hex(text: string): Promise<string> {
  const enc = new TextEncoder().encode(text);
  const digest = await crypto.subtle.digest("SHA-256", enc);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

async function deriveAesKey(passphrase: string, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  if (!passphrase || passphrase.length < 10) {
    throw new Error("يجب ألا تقل كلمة سر التشفير عن 10 أحرف.");
  }
  const keyMaterial = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

async function fetchEntireTable(table: string): Promise<Record<string, unknown>[]> {
  const allRows: Record<string, unknown>[] = [];
  let from = 0;

  while (true) {
    const to = from + PAGE_SIZE - 1;
    const { data, error } = await supabase
      .from(table)
      .select("*")
      .range(from, to);

    if (error) {
      throw new Error(`فشل تصدير جدول ${table}: ${error.message}`);
    }
    if (!data || data.length === 0) break;

    allRows.push(...(data as Record<string, unknown>[]));
    if (data.length < PAGE_SIZE) break;
    from += PAGE_SIZE;
  }

  return allRows;
}

export async function exportFullBackupFromSupabase(
  onProgress?: (msg: string) => void
): Promise<PlainBackupPayload> {
  if (!isSupabaseConfigured) {
    throw new Error("إعدادات Supabase غير مكتملة.");
  }

  const tables: Record<string, Record<string, unknown>[]> = {};
  const rowCounts: Record<string, number> = {};
  const tableHashes: Record<string, string> = {};
  let totalRows = 0;

  for (const table of CORE_BACKUP_TABLES) {
    onProgress?.(`جارٍ تصدير جدول: ${table}...`);
    const rows = await fetchEntireTable(table);
    tables[table] = rows;
    rowCounts[table] = rows.length;
    totalRows += rows.length;
    tableHashes[table] = await sha256Hex(JSON.stringify(rows));
  }

  return {
    manifest: {
      version: 1,
      createdAtIso: new Date().toISOString(),
      totalRows,
      rowCounts,
      tableHashes,
    },
    tables,
  };
}

export async function encryptBackupInBrowser(
  payload: PlainBackupPayload,
  passphrase: string
): Promise<EncryptedBackupEnvelope> {
  const plaintext = JSON.stringify(payload);
  const plaintextBytes = new TextEncoder().encode(plaintext);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(passphrase, salt, PBKDF2_ITERATIONS);

  const cipherBuffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    plaintextBytes
  );

  return {
    magic: BROWSER_BACKUP_MAGIC,
    version: 1,
    kdf: "pbkdf2-sha256",
    iterations: PBKDF2_ITERATIONS,
    algorithm: "aes-256-gcm",
    createdAtIso: new Date().toISOString(),
    saltB64: bytesToBase64(salt),
    ivB64: bytesToBase64(iv),
    ciphertextB64: bytesToBase64(new Uint8Array(cipherBuffer)),
    plaintextSha256: await sha256Hex(plaintext),
  };
}

export async function decryptAndVerifyBackupFile(
  rawText: string,
  passphrase: string
): Promise<BackupVerificationReport> {
  let parsed: any;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      wasEncrypted: false,
      errors: ["الملف ليس بصيغة JSON صالحة."],
      warnings: [],
      rowCounts: {},
      totalRows: 0,
    };
  }

  let wasEncrypted = false;
  let backupObj: any = parsed;

  if (parsed && parsed.magic === BROWSER_BACKUP_MAGIC) {
    wasEncrypted = true;
    try {
      const salt = base64ToBytes(String(parsed.saltB64 || ""));
      const iv = base64ToBytes(String(parsed.ivB64 || ""));
      const ciphertext = base64ToBytes(String(parsed.ciphertextB64 || ""));
      const iterations = Number(parsed.iterations) || PBKDF2_ITERATIONS;
      const key = await deriveAesKey(passphrase, salt, iterations);

      const plainBuffer = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: iv as BufferSource },
        key,
        ciphertext as BufferSource
      );
      const plaintext = new TextDecoder().decode(plainBuffer);
      const computedHash = await sha256Hex(plaintext);
      if (parsed.plaintextSha256 && computedHash !== parsed.plaintextSha256) {
        return {
          ok: false,
          wasEncrypted: true,
          errors: ["عدم تطابق بصمة التحقق SHA-256 — الملف تالف أو تم تعديله."],
          warnings: [],
          rowCounts: {},
          totalRows: 0,
        };
      }
      backupObj = JSON.parse(plaintext);
    } catch (err: any) {
      return {
        ok: false,
        wasEncrypted: true,
        errors: [
          passphrase.length < 10
            ? "أدخل كلمة سر التشفير (10 أحرف على الأقل)."
            : "فشل فك التشفير: كلمة السر غير صحيحة أو الملف تالف.",
        ],
        warnings: [],
        rowCounts: {},
        totalRows: 0,
      };
    }
  } else if (parsed && parsed.magic === "MS_EMAN_BACKUP_ENC_V1") {
    return {
      ok: false,
      wasEncrypted: true,
      errors: ["هذا ملف CLI مشفر بـ scrypt؛ افحصه عبر الأمر: BACKUP_PASSPHRASE=... node scripts/verifyBackup.mjs"],
      warnings: [],
      rowCounts: {},
      totalRows: 0,
    };
  }

  const errors: string[] = [];
  const warnings: string[] = [];
  const rowCounts: Record<string, number> = {};
  let totalRows = 0;

  if (!backupObj || typeof backupObj.tables !== "object" || !backupObj.tables) {
    return {
      ok: false,
      wasEncrypted,
      errors: ["بنية النسخة الاحتياطية غير صالحة (لا تحتوي على كائن tables)."],
      warnings: [],
      rowCounts: {},
      totalRows: 0,
    };
  }

  const tables = backupObj.tables as Record<string, unknown[]>;
  for (const name of CORE_BACKUP_TABLES) {
    if (!Array.isArray(tables[name])) {
      warnings.push(`الجدول ${name} غير موجود أو فارغ.`);
      rowCounts[name] = 0;
    } else {
      rowCounts[name] = tables[name].length;
      totalRows += tables[name].length;
    }
  }

  if (backupObj.manifest?.tableHashes) {
    for (const [name, expected] of Object.entries(backupObj.manifest.tableHashes as Record<string, string>)) {
      const rows = Array.isArray(tables[name]) ? tables[name] : [];
      const actual = await sha256Hex(JSON.stringify(rows));
      if (actual !== expected) {
        errors.push(`اختلاف في بصمة الجدول (${name}).`);
      }
    }
  } else {
    warnings.push("النسخة لا تحتوي على بصمات التحقق (manifest.tableHashes).");
  }

  // Duplicate student barcodes + orphan child FK checks
  const studentIds = new Set<string>();
  const seenBarcodes = new Set<string>();
  let dupBarcodes = 0;
  for (const s of Array.isArray(tables.students) ? (tables.students as any[]) : []) {
    if (s?.id) studentIds.add(String(s.id));
    const b = String(s?.barcode || "").trim();
    if (!b) errors.push("تم اكتشاف طالب بدون باركود.");
    else if (seenBarcodes.has(b)) dupBarcodes += 1;
    seenBarcodes.add(b);
  }
  if (dupBarcodes > 0) errors.push(`باركود طلاب مكرر: ${dupBarcodes}`);

  if (studentIds.size > 0) {
    for (const child of ["attendance_logs", "payments", "exams", "homework", "chat_messages"]) {
      let orphans = 0;
      for (const r of Array.isArray(tables[child]) ? (tables[child] as any[]) : []) {
        if (r?.student_id && !studentIds.has(String(r.student_id))) orphans += 1;
      }
      if (orphans > 0) errors.push(`سجلات يتيمة في ${child} (student_id غير موجود): ${orphans}`);
    }
  }

  return {
    ok: errors.length === 0,
    wasEncrypted,
    errors,
    warnings,
    rowCounts,
    totalRows,
    createdAtIso: backupObj.manifest?.createdAtIso,
  };
}

export function triggerJsonDownload(data: unknown, filename: string): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
