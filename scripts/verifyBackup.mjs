/**
 * scripts/verifyBackup.mjs
 *
 * Read-only CLI verifier for plain JSON or encrypted (.enc.json) backups.
 * Never modifies any database or file.
 *
 * Usage:
 *   node scripts/verifyBackup.mjs path/to/backup.json
 *   BACKUP_PASSPHRASE="..." node scripts/verifyBackup.mjs path/to/backup.enc.json
 */

import fs from "node:fs";
import path from "node:path";
import { BACKUP_MAGIC, decryptBackupEnvelope, validateBackupData } from "./backupCrypto.mjs";

const targetPath = process.argv[2];
if (!targetPath) {
  console.error("Usage: node scripts/verifyBackup.mjs <backup-file-path>");
  process.exit(1);
}

const resolved = path.resolve(targetPath);
if (!fs.existsSync(resolved)) {
  console.error(`Backup file not found: ${resolved}`);
  process.exit(1);
}

const rawText = fs.readFileSync(resolved, "utf8");
const parsed = JSON.parse(rawText);

let backupObj = parsed;
if (parsed && parsed.magic === BACKUP_MAGIC) {
  const passphrase = process.env.BACKUP_PASSPHRASE || "";
  if (!passphrase) {
    console.error("Encrypted backup detected. Set BACKUP_PASSPHRASE environment variable to verify.");
    process.exit(1);
  }
  backupObj = decryptBackupEnvelope(parsed, passphrase);
  console.log("PASS: AES-256-GCM decryption & envelope SHA-256 verified.");
}

const report = validateBackupData(backupObj);
console.log("Row counts:", JSON.stringify(report.rowCounts));
console.log("Total rows:", report.totalRows);
if (report.warnings.length > 0) {
  console.log("Warnings:", report.warnings.join(" | "));
}
if (!report.ok) {
  console.error("FAIL: Backup validation failed:");
  for (const err of report.errors) console.error("  - " + err);
  process.exit(1);
}

console.log("PASS: Backup integrity, uniqueness & foreign-key checks succeeded.");
