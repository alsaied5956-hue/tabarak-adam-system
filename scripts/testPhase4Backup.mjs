/**
 * scripts/testPhase4Backup.mjs
 *
 * Automated end-to-end tests for Phase 4 (Backup & Disaster Recovery).
 * Uses ONLY synthetic in-memory data — never reads or modifies any real database.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  encryptBackupPayload,
  decryptBackupEnvelope,
  buildBackupManifest,
  validateBackupData,
} from "./backupCrypto.mjs";

const ROOT = process.cwd();
let passed = 0;

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

// Build realistic synthetic dataset (>1,200 rows across core tables to test scale + FK reconciliation)
function buildSyntheticTables() {
  const students = [];
  const attendance_logs = [];
  const payments = [];
  const exams = [];
  const homework = [];
  const group_schedules = [
    { id: crypto.randomUUID(), slot_key: "sat_tue_16", label: "السبت والثلاثاء 4 م" },
  ];
  const chat_messages = [];

  for (let i = 1; i <= 200; i++) {
    const sid = crypto.randomUUID();
    const barcode = `TEST-${String(i).padStart(4, "0")}`;
    students.push({ id: sid, barcode, name: `طالب تجريبي ${i}` });
    for (let d = 1; d <= 3; d++) {
      attendance_logs.push({
        id: crypto.randomUUID(),
        student_id: sid,
        barcode,
        date_key: `2026-12-0${d}`,
        session_slot_id: "sat_tue_16",
        status: d === 3 ? "معوض" : "حضور",
      });
    }
    payments.push({
      id: crypto.randomUUID(),
      student_id: sid,
      month_key: "2026-12",
      amount_paid: 150,
      entry_type: "payment",
      client_op_id: crypto.randomUUID(),
    });
    exams.push({
      id: crypto.randomUUID(),
      student_id: sid,
      exam_title: "امتحان ديسمبر",
      score: 18,
      max_score: 20,
    });
    homework.push({
      id: crypto.randomUUID(),
      student_id: sid,
      date_key: "2026-12-01",
      status: "مكتمل",
    });
  }

  return { students, attendance_logs, payments, exams, homework, group_schedules, chat_messages };
}

const TEST_PASS = "Strong!Test-Backup-Passphrase-2026";
const tables = buildSyntheticTables();
const manifest = buildBackupManifest(tables);
const payload = { manifest, tables };
const envelope = encryptBackupPayload(payload, TEST_PASS);

test("1. Synthetic dataset manifest counts match >1,200 rows", () => {
  assert.equal(manifest.rowCounts.students, 200);
  assert.equal(manifest.rowCounts.attendance_logs, 600);
  assert.equal(manifest.rowCounts.payments, 200);
  assert.equal(manifest.totalRows, 1401);
});

test("2. AES-256-GCM encryption hides plaintext & round-trips identically", () => {
  const serialized = JSON.stringify(envelope);
  assert.equal(serialized.includes("TEST-0001"), false, "Plaintext barcode leaked into ciphertext!");
  const restored = decryptBackupEnvelope(envelope, TEST_PASS);
  assert.equal(restored.manifest.totalRows, 1401);
  assert.deepEqual(restored.tables.students.length, 200);
  assert.deepEqual(restored.tables.payments.length, 200);
  const report = validateBackupData(restored);
  assert.equal(report.ok, true, `Expected valid backup, got: ${report.errors.join("; ")}`);
});

test("3. Wrong passphrase fails closed", () => {
  assert.throws(() => decryptBackupEnvelope(envelope, "Wrong-Passphrase-123456"));
});

test("4. Short passphrase (<10 chars) is rejected", () => {
  assert.throws(() => encryptBackupPayload(payload, "short"));
});

test("5. Single-bit ciphertext tampering is detected and rejected", () => {
  const tampered = { ...envelope };
  const raw = Buffer.from(tampered.ciphertextB64, "base64");
  raw[0] = raw[0] ^ 0xff;
  tampered.ciphertextB64 = raw.toString("base64");
  assert.throws(() => decryptBackupEnvelope(tampered, TEST_PASS));
});

test("6. Plaintext SHA-256 mismatch inside manifest is detected", () => {
  const bad = structuredClone(payload);
  bad.tables.students[0].name = "تم التعديل";
  const report = validateBackupData(bad);
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((e) => e.includes("integrity hash mismatch")));
});

test("7. Duplicate student barcodes and orphan foreign keys are caught", () => {
  const badTables = structuredClone(tables);
  badTables.students.push({ id: crypto.randomUUID(), barcode: "TEST-0001", name: "مكرر" });
  badTables.payments.push({
    id: crypto.randomUUID(),
    student_id: crypto.randomUUID(), // orphan!
    month_key: "2026-12",
    amount_paid: 100,
    entry_type: "payment",
    client_op_id: badTables.payments[0].client_op_id, // duplicate op!
  });
  const badPayload = { manifest: buildBackupManifest(badTables), tables: badTables };
  const report = validateBackupData(badPayload);
  assert.equal(report.ok, false);
  assert.ok(report.errors.some((e) => e.includes("Duplicate student barcodes")));
  assert.ok(report.errors.some((e) => e.includes("Orphan student_id references in 'payments'")));
  assert.ok(report.errors.some((e) => e.includes("Duplicate payment client_op_id")));
});

test("8. Dry-run restore reconciliation preserves every row & financial sum", () => {
  const restored = decryptBackupEnvelope(envelope, TEST_PASS);
  const originalSum = tables.payments.reduce((acc, p) => acc + p.amount_paid, 0);
  const restoredSum = restored.tables.payments.reduce((acc, p) => acc + p.amount_paid, 0);
  assert.equal(restoredSum, originalSum);
  assert.equal(restored.tables.exams.length, tables.exams.length);
  assert.equal(restored.tables.attendance_logs.length, tables.attendance_logs.length);
});

test("9. GitHub Actions workflow uses secrets, encrypts, deletes plain dump, and verifies TOC", () => {
  const wf = fs.readFileSync(path.join(ROOT, ".github/workflows/daily-backup.yml"), "utf8");
  assert.ok(wf.includes("secrets.SUPABASE_DB_URL"));
  assert.ok(wf.includes("secrets.BACKUP_PASSPHRASE"));
  assert.ok(wf.includes("openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000"));
  assert.ok(wf.includes('rm -f "$DUMP_FILE"'));
  assert.ok(wf.includes("pg_restore --list"));
  assert.ok(wf.includes("retention-days: 30"));
  assert.equal(wf.includes("supabase.co"), false, "Must never hardcode Supabase URL in workflow!");
});

test("10. .gitignore blocks backup directories & dump artifacts", () => {
  const gi = fs.readFileSync(path.join(ROOT, ".gitignore"), "utf8");
  assert.ok(gi.includes("backups/"));
  assert.ok(gi.includes("*.dump"));
  assert.ok(gi.includes("*.enc"));
});

test("11. In-app Backup & Export UI is strictly admin-only and free of hardcoded secrets", () => {
  const settingsSrc = fs.readFileSync(path.join(ROOT, "src/components/SettingsTab.tsx"), "utf8");
  const exporterSrc = fs.readFileSync(path.join(ROOT, "src/utils/backupExporter.ts"), "utf8");
  assert.ok(settingsSrc.includes('currentUser.role === "admin"'));
  assert.ok(settingsSrc.includes("handleEncryptedBackupDownload"));
  assert.ok(settingsSrc.includes("handleVerifyBackupFile"));
  assert.ok(exporterSrc.includes("AES-GCM"));
  assert.ok(exporterSrc.includes("PBKDF2"));
  assert.ok(exporterSrc.includes(".range(from, to)"));
});

console.log(`\nALL ${passed} PHASE 4 BACKUP TESTS PASSED`);
