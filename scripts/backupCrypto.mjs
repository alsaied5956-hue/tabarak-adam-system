/**
 * scripts/backupCrypto.mjs
 *
 * Shared AES-256-GCM authenticated encryption & SHA-256 integrity helpers
 * for Phase 4 encrypted backups (Node built-in crypto — zero external deps).
 */

import crypto from "node:crypto";

export const BACKUP_FORMAT_VERSION = 1;
export const BACKUP_MAGIC = "MS_EMAN_BACKUP_ENC_V1";
const SCRYPT_KEYLEN = 32;
const SALT_BYTES = 16;
const IV_BYTES = 12;

export function sha256Hex(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), "utf8");
  return crypto.createHash("sha256").update(buf).digest("hex");
}

function deriveKey(passphrase, salt) {
  if (!passphrase || typeof passphrase !== "string" || passphrase.length < 10) {
    throw new Error("BACKUP_PASSPHRASE must be at least 10 characters long.");
  }
  return crypto.scryptSync(passphrase, salt, SCRYPT_KEYLEN, {
    N: 16384,
    r: 8,
    p: 1,
  });
}

/**
 * Encrypts a JSON backup payload using AES-256-GCM with scrypt key derivation.
 * Returns a JSON-serializable envelope containing magic, salt, iv, authTag, ciphertext, and plaintextSha256.
 */
export function encryptBackupPayload(plaintextObj, passphrase) {
  const plaintextJson = JSON.stringify(plaintextObj);
  const plaintextBuf = Buffer.from(plaintextJson, "utf8");
  const salt = crypto.randomBytes(SALT_BYTES);
  const iv = crypto.randomBytes(IV_BYTES);
  const key = deriveKey(passphrase, salt);

  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintextBuf), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    magic: BACKUP_MAGIC,
    version: BACKUP_FORMAT_VERSION,
    kdf: "scrypt",
    algorithm: "aes-256-gcm",
    createdAtIso: new Date().toISOString(),
    saltB64: salt.toString("base64"),
    ivB64: iv.toString("base64"),
    authTagB64: authTag.toString("base64"),
    ciphertextB64: ciphertext.toString("base64"),
    plaintextSha256: sha256Hex(plaintextBuf),
    plaintextBytes: plaintextBuf.length,
  };
}

/**
 * Decrypts and strictly authenticates an AES-256-GCM backup envelope.
 * Throws immediately on wrong passphrase, tampered ciphertext, or SHA-256 mismatch.
 */
export function decryptBackupEnvelope(envelope, passphrase) {
  if (!envelope || envelope.magic !== BACKUP_MAGIC || envelope.algorithm !== "aes-256-gcm") {
    throw new Error("Invalid encrypted backup envelope header.");
  }
  const salt = Buffer.from(envelope.saltB64 || "", "base64");
  const iv = Buffer.from(envelope.ivB64 || "", "base64");
  const authTag = Buffer.from(envelope.authTagB64 || "", "base64");
  const ciphertext = Buffer.from(envelope.ciphertextB64 || "", "base64");

  if (salt.length !== SALT_BYTES || iv.length !== IV_BYTES || authTag.length !== 16) {
    throw new Error("Corrupted encryption parameters in backup envelope.");
  }

  const key = deriveKey(passphrase, salt);
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(authTag);

  const plaintextBuf = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  const computedHash = sha256Hex(plaintextBuf);
  if (envelope.plaintextSha256 && computedHash !== envelope.plaintextSha256) {
    throw new Error(
      `SHA-256 checksum mismatch! expected=${envelope.plaintextSha256} actual=${computedHash}`
    );
  }

  return JSON.parse(plaintextBuf.toString("utf8"));
}

export const CORE_BACKUP_TABLES = [
  "students",
  "attendance_logs",
  "payments",
  "exams",
  "homework",
  "group_schedules",
  "chat_messages",
];

/**
 * Builds canonical backup manifest (counts + deterministic table SHA-256 digests).
 */
export function buildBackupManifest(tables) {
  const rowCounts = {};
  const tableHashes = {};
  let totalRows = 0;
  for (const name of Object.keys(tables).sort()) {
    const rows = Array.isArray(tables[name]) ? tables[name] : [];
    rowCounts[name] = rows.length;
    totalRows += rows.length;
    tableHashes[name] = sha256Hex(JSON.stringify(rows));
  }
  return {
    version: BACKUP_FORMAT_VERSION,
    createdAtIso: new Date().toISOString(),
    totalRows,
    rowCounts,
    tableHashes,
  };
}

/**
 * Validates backup structure, manifest hashes, duplicate student barcodes,
 * duplicate payment client_op_ids, and orphan foreign keys (`student_id`).
 * Never mutates input or touches any live database.
 */
export function validateBackupData(backupObj) {
  const errors = [];
  const warnings = [];

  if (!backupObj || typeof backupObj !== "object" || !backupObj.tables || typeof backupObj.tables !== "object") {
    return {
      ok: false,
      errors: ["Backup JSON is missing required 'tables' object."],
      warnings: [],
      rowCounts: {},
      totalRows: 0,
    };
  }

  const tables = backupObj.tables;
  const rowCounts = {};
  let totalRows = 0;

  for (const name of CORE_BACKUP_TABLES) {
    if (!Array.isArray(tables[name])) {
      warnings.push(`Table '${name}' is missing or not an array.`);
      rowCounts[name] = 0;
    } else {
      rowCounts[name] = tables[name].length;
      totalRows += tables[name].length;
    }
  }

  // Verify manifest hashes when present
  if (backupObj.manifest && backupObj.manifest.tableHashes) {
    for (const [name, expectedHash] of Object.entries(backupObj.manifest.tableHashes)) {
      const rows = Array.isArray(tables[name]) ? tables[name] : [];
      const actualHash = sha256Hex(JSON.stringify(rows));
      if (actualHash !== expectedHash) {
        errors.push(`Table '${name}' integrity hash mismatch.`);
      }
    }
  } else {
    warnings.push("Backup has no manifest.tableHashes (legacy/unsealed format).");
  }

  // Duplicate student barcode check
  const studentIds = new Set();
  const seenBarcodes = new Set();
  const duplicateBarcodes = [];
  for (const s of Array.isArray(tables.students) ? tables.students : []) {
    if (s?.id) studentIds.add(String(s.id));
    const b = String(s?.barcode || "").trim();
    if (!b) {
      errors.push("Found student record with empty barcode.");
      continue;
    }
    if (seenBarcodes.has(b)) duplicateBarcodes.push(b);
    seenBarcodes.add(b);
  }
  if (duplicateBarcodes.length > 0) {
    errors.push(`Duplicate student barcodes detected: ${duplicateBarcodes.slice(0, 10).join(", ")}`);
  }

  // Orphan foreign key checks (only when student IDs exist)
  if (studentIds.size > 0) {
    for (const childTable of ["attendance_logs", "payments", "exams", "homework", "chat_messages"]) {
      let orphanCount = 0;
      for (const row of Array.isArray(tables[childTable]) ? tables[childTable] : []) {
        if (row?.student_id && !studentIds.has(String(row.student_id))) {
          orphanCount += 1;
        }
      }
      if (orphanCount > 0) {
        errors.push(`Orphan student_id references in '${childTable}': ${orphanCount}`);
      }
    }
  }

  // Duplicate client_op_id check on payments
  const seenPaymentOps = new Set();
  let dupPaymentOps = 0;
  for (const p of Array.isArray(tables.payments) ? tables.payments : []) {
    if (!p?.client_op_id) continue;
    const op = String(p.client_op_id);
    if (seenPaymentOps.has(op)) dupPaymentOps += 1;
    seenPaymentOps.add(op);
  }
  if (dupPaymentOps > 0) {
    errors.push(`Duplicate payment client_op_id values detected: ${dupPaymentOps}`);
  }

  return {
    ok: errors.length === 0,
    errors,
    warnings,
    rowCounts,
    totalRows,
  };
}
