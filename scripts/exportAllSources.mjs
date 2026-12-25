#!/usr/bin/env node
/**
 * scripts/exportAllSources.mjs
 *
 * PHASE 0 — STRICTLY READ-ONLY Multi-Source Export & Conflict Reconciliation Tool.
 *
 * Covers:
 *   1. Supabase PostgreSQL (paginated to completion, ZERO fixed row caps)
 *   2. Firebase Firestore (REST API paginated via pageToken across all known collections)
 *   3. Firebase Realtime Database (REST API read-only .json export when DATABASE_URL is set)
 *   4. Local Express server JSON files (data/center_live_state.json, entry/exit logs, devices/*)
 *   5. Bundled seed backup (src/data/centerBackup.json)
 *   6. Unsynced browser/device queue exports (--device-queues=<fileOrDir>)
 *
 * Safety guarantees:
 *   - ZERO writes, deletes, updates, or resets on any database or live app file.
 *   - Never hardcodes API keys or prints secrets/passwords.
 *   - Redacts user password fields in summary output.
 *   - Writes raw export snapshots + manifest.json + conflicts_report.json to exports/phase0_<ts>/
 *
 * Usage:
 *   node scripts/exportAllSources.mjs
 *   node scripts/exportAllSources.mjs --device-queues=./my_device_exports
 *   node scripts/exportAllSources.mjs --out=./exports/custom_run
 *   node scripts/exportAllSources.mjs --print-browser-snippet
 *
 * Optional env vars (read from process.env ONLY):
 *   SUPABASE_URL (or VITE_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_URL)
 *   SUPABASE_SERVICE_KEY (preferred for full read) or SUPABASE_ANON_KEY / VITE_SUPABASE_ANON_KEY / NEXT_PUBLIC_SUPABASE_ANON_KEY
 *   FIREBASE_PROJECT_ID (or reads projectId from firebase-applet-config.json)
 *   FIREBASE_DATABASE_ID (or reads firestoreDatabaseId from firebase-applet-config.json)
 *   FIREBASE_API_KEY (optional if rules require or public REST key needed)
 *   FIREBASE_DATABASE_URL (or VITE_FIREBASE_DATABASE_URL / NEXT_PUBLIC_FIREBASE_DATABASE_URL)
 *   FIREBASE_AUTH_TOKEN (optional Bearer token for secured Firestore/RTDB)
 */

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const ROOT = process.cwd();
const args = process.argv.slice(2);

if (args.includes("--print-browser-snippet")) {
  console.log(`/* Run this READ-ONLY snippet in DevTools Console on EACH phone/laptop.
 * It NEVER modifies or deletes anything — it downloads one JSON file per device.
 */
(async () => {
  const out = {
    exportedAt: new Date().toISOString(),
    origin: location.origin,
    userAgent: navigator.userAgent,
    localStorageKeys: {},
    indexedDB: {},
  };
  const targetLsKeys = [
    "center_data_v2",
    "center_pending_sync_v2",
    "center_last_sync_time",
    "aiman_parent_offline_notifications_v3",
    "aiman_financial_ledger_v3",
    "aiman_emergency_backup_v3",
    "aiman_smart_sync_queue_v1",
    "app_persistent_device_id",
    "aiman_device_client_id_v3",
    "aiman_device_id",
    "aiman_last_successful_sync_v3",
    "center_firestore_quota_until",
  ];
  for (const k of Object.keys(localStorage)) {
    if (targetLsKeys.includes(k) || k.startsWith("aiman_") || k.startsWith("center_")) {
      const val = localStorage.getItem(k);
      try { out.localStorageKeys[k] = JSON.parse(val); } catch { out.localStorageKeys[k] = val; }
    }
  }
  const dbNames = ["AimanCenterDB_v1", "AimanUnifiedOfflineDB_v3"];
  for (const name of dbNames) {
    try {
      const db = await new Promise((resolve, reject) => {
        const req = indexedDB.open(name);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const stores = Array.from(db.objectStoreNames);
      out.indexedDB[name] = { version: db.version, stores: {} };
      for (const s of stores) {
        out.indexedDB[name].stores[s] = await new Promise((resolve, reject) => {
          const tx = db.transaction([s], "readonly");
          const req = tx.objectStore(s).getAll();
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => reject(req.error);
        });
      }
      db.close();
    } catch (e) {
      out.indexedDB[name] = { error: String(e) };
    }
  }
  const devId = localStorage.getItem("app_persistent_device_id") || localStorage.getItem("aiman_device_client_id_v3") || "device";
  const blob = new Blob([JSON.stringify(out, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "device_queue_" + devId + "_" + new Date().toISOString().replace(/[:.]/g, "-") + ".json";
  a.click();
  console.log("Exported read-only device snapshot:", out);
})();`);
  process.exit(0);
}

function getArgValue(prefix) {
  const found = args.find((a) => a.startsWith(prefix + "="));
  return found ? found.slice(prefix.length + 1) : null;
}

const ts = new Date().toISOString().replace(/[:.]/g, "-");
const outDir = path.resolve(ROOT, getArgValue("--out") || path.join("exports", `phase0_${ts}`));
const deviceQueuePath = getArgValue("--device-queues");
const skipRemote = args.includes("--local-only");

fs.mkdirSync(outDir, { recursive: true });

function sha256(content) {
  return crypto.createHash("sha256").update(content).digest("hex");
}

function writeJson(relName, data) {
  const fullPath = path.join(outDir, relName);
  fs.mkdirSync(path.dirname(fullPath), { recursive: true });
  const text = JSON.stringify(data, null, 2);
  fs.writeFileSync(fullPath, text, "utf-8");
  return { file: relName, bytes: Buffer.byteLength(text, "utf-8"), sha256: sha256(text) };
}

function envFirst(...names) {
  for (const n of names) {
    const v = process.env[n];
    if (v && v.trim()) return v.trim();
  }
  return "";
}

// De-compact student objects (handles mixed short keys like b,n,g,d,p,pp,ad,abd AND full keys)
const CODE_TO_STATUS = { 1: "حضور", 2: "غائب", 3: "تأخير", 4: "إذن" };

function normalizeStatus(v) {
  if (typeof v === "number" && CODE_TO_STATUS[v]) return CODE_TO_STATUS[v];
  const s = String(v ?? "").trim();
  if (s === "غياب") return "غائب";
  return s;
}

function normalizeStudent(raw) {
  if (!raw || typeof raw !== "object") return null;
  const barcode = String(raw.barcode ?? raw.b ?? "").trim();
  if (!barcode) return null;
  return {
    barcode,
    name: String(raw.name ?? raw.n ?? "").trim(),
    groupGrade: String(raw.groupGrade ?? raw.grade ?? raw.g ?? "").trim(),
    groupDays: String(raw.groupDays ?? raw.group_days ?? raw.d ?? "").trim(),
    groupTime: String(raw.groupTime ?? raw.group_time ?? raw.gt ?? "").trim(),
    phone: String(raw.phone ?? raw.p ?? "").trim(),
    parentPhone: String(raw.parentPhone ?? raw.parent_phone ?? raw.pp ?? "").trim(),
    customMonthlyFee: raw.customMonthlyFee ?? raw.monthly_fee ?? raw.fee ?? null,
    totalAttendanceDays: Number(raw.totalAttendanceDays ?? raw.ad ?? 0),
    totalAbsentDays: Number(raw.totalAbsentDays ?? raw.abd ?? 0),
    examHistoryCount: Array.isArray(raw.examHistory) ? raw.examHistory.length : Array.isArray(raw.eh) ? raw.eh.length : 0,
    homeworkLogCount:
      raw.homeworkLogs && typeof raw.homeworkLogs === "object"
        ? Array.isArray(raw.homeworkLogs)
          ? raw.homeworkLogs.length
          : Object.keys(raw.homeworkLogs).length
        : 0,
  };
}

function normalizeSnapshotState(raw) {
  const students = new Map();
  for (const s of raw?.students || []) {
    const ns = normalizeStudent(s);
    if (ns) students.set(ns.barcode, ns);
  }
  const attendance = new Map(); // dateKey|barcode -> status
  for (const [dateKey, dayMap] of Object.entries(raw?.attendanceHistory || {})) {
    if (!dayMap || typeof dayMap !== "object") continue;
    for (const [barcode, status] of Object.entries(dayMap)) {
      attendance.set(`${dateKey}|${String(barcode).trim()}`, normalizeStatus(status));
    }
  }
  const payments = new Map(); // monthKey|barcode -> { amount, date, note }
  for (const [monthKey, monthMap] of Object.entries(raw?.payments || {})) {
    if (!monthMap || typeof monthMap !== "object") continue;
    for (const [barcode, p] of Object.entries(monthMap)) {
      if (!p || typeof p !== "object") continue;
      payments.set(`${monthKey}|${String(barcode).trim()}`, {
        amount: Number(p.amount ?? p.amount_paid ?? 0),
        date: String(p.date ?? p.payment_date ?? "").slice(0, 10),
        note: String(p.note ?? p.notes ?? "").trim(),
      });
    }
  }
  return {
    students,
    attendance,
    payments,
    deletedBarcodes: new Set((raw?.deletedBarcodes || []).map((b) => String(b).trim()).filter(Boolean)),
    deletedPaymentKeys: new Set((raw?.deletedPaymentKeys || []).map((k) => String(k).trim()).filter(Boolean)),
    deletedAttendanceKeys: new Set((raw?.deletedAttendanceKeys || []).map((k) => String(k).trim()).filter(Boolean)),
    platformMessagesCount: (raw?.platformMessages || []).length,
    pendingWhatsAppCount: (raw?.pendingWhatsAppMessages || []).length,
    usersCount: (raw?.usersList || []).length,
  };
}

function redactUsers(raw) {
  if (!raw || typeof raw !== "object") return raw;
  const clone = { ...raw };
  if (Array.isArray(clone.usersList)) {
    clone.usersList = clone.usersList.map((u) => {
      if (!u || typeof u !== "object") return u;
      const { pass, password, ...rest } = u;
      return { ...rest, hasPassword: Boolean(pass || password) };
    });
  }
  return clone;
}

const manifest = {
  generatedAt: new Date().toISOString(),
  mode: "READ_ONLY",
  outDir: path.relative(ROOT, outDir),
  sources: {},
  filesWritten: [],
};

const normalizedSources = new Map(); // sourceName -> normalizedSnapshotState

// ---------------------------------------------------------------------
// 1. LOCAL SERVER JSON FILES
// ---------------------------------------------------------------------
function readLocalJsonSource(label, relPath, isStateObject = false) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) {
    manifest.sources[label] = { status: "MISSING", path: relPath };
    return;
  }
  const text = fs.readFileSync(full, "utf-8");
  const data = JSON.parse(text);
  const safeData = isStateObject ? redactUsers(data) : data;
  const meta = writeJson(`local/${relPath.replace(/[\\/]/g, "__")}`, safeData);
  manifest.filesWritten.push(meta);

  if (isStateObject) {
    const norm = normalizeSnapshotState(data);
    normalizedSources.set(label, norm);
    manifest.sources[label] = {
      status: "EXPORTED",
      path: relPath,
      bytes: Buffer.byteLength(text, "utf-8"),
      sha256: sha256(text),
      updatedAt: data.updatedAt ?? null,
      syncedAtIso: data.syncedAtIso ?? null,
      counts: {
        students: norm.students.size,
        attendanceDays: Object.keys(data.attendanceHistory || {}).length,
        attendanceRecords: norm.attendance.size,
        paymentMonths: Object.keys(data.payments || {}).length,
        paymentRecords: norm.payments.size,
        platformMessages: norm.platformMessagesCount,
        pendingWhatsAppMessages: norm.pendingWhatsAppCount,
        users: norm.usersCount,
        deletedBarcodes: norm.deletedBarcodes.size,
        deletedPaymentKeys: norm.deletedPaymentKeys.size,
        deletedAttendanceKeys: norm.deletedAttendanceKeys.size,
      },
    };
  } else {
    manifest.sources[label] = {
      status: "EXPORTED",
      path: relPath,
      bytes: Buffer.byteLength(text, "utf-8"),
      sha256: sha256(text),
      counts: { records: Array.isArray(data) ? data.length : Object.keys(data || {}).length },
    };
  }
}

readLocalJsonSource("server_live_state", "data/center_live_state.json", true);
readLocalJsonSource("bundled_seed_backup", "src/data/centerBackup.json", true);
readLocalJsonSource("server_entry_exit_logs", "data/center_entry_exit_logs.json", false);

const devicesDir = path.join(ROOT, "data", "devices");
if (fs.existsSync(devicesDir)) {
  for (const entry of fs.readdirSync(devicesDir)) {
    if (!entry.endsWith(".json")) continue;
    readLocalJsonSource(`server_device:${entry}`, path.join("data", "devices", entry), false);
  }
}

// ---------------------------------------------------------------------
// 2. UNSYNCED DEVICE QUEUE EXPORTS (provided via --device-queues=...)
// ---------------------------------------------------------------------
const devicePendingOps = [];
if (deviceQueuePath) {
  const full = path.resolve(ROOT, deviceQueuePath);
  const files = [];
  if (fs.existsSync(full)) {
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      for (const f of fs.readdirSync(full)) {
        if (f.endsWith(".json")) files.push(path.join(full, f));
      }
    } else if (full.endsWith(".json")) {
      files.push(full);
    }
  }
  const summary = [];
  for (const f of files) {
    const raw = JSON.parse(fs.readFileSync(f, "utf-8"));
    const base = path.basename(f);
    const meta = writeJson(`device_queues/${base}`, raw);
    manifest.filesWritten.push(meta);

    const lsState = raw?.localStorageKeys?.center_data_v2;
    if (lsState && typeof lsState === "object" && Array.isArray(lsState.students)) {
      normalizedSources.set(`device:${base}`, normalizeSnapshotState(lsState));
    }
    const wal = raw?.indexedDB?.AimanUnifiedOfflineDB_v3?.stores?.wal_queue || raw?.indexedDB?.AimanUnifiedOfflineDB_v3?.stores?.wal || [];
    const oldPending = raw?.indexedDB?.AimanCenterDB_v1?.stores?.pending_operations || [];
    const smartQueue = raw?.localStorageKeys?.aiman_smart_sync_queue_v1 || [];
    const notifQueue = raw?.localStorageKeys?.aiman_parent_offline_notifications_v3 || [];

    for (const op of [...(Array.isArray(wal) ? wal : []), ...(Array.isArray(oldPending) ? oldPending : []), ...(Array.isArray(smartQueue) ? smartQueue : [])]) {
      devicePendingOps.push({ file: base, op });
    }
    summary.push({
      file: base,
      walCount: Array.isArray(wal) ? wal.length : 0,
      legacyPendingOpsCount: Array.isArray(oldPending) ? oldPending.length : 0,
      smartQueueCount: Array.isArray(smartQueue) ? smartQueue.length : 0,
      parentNotifQueueCount: Array.isArray(notifQueue) ? notifQueue.length : 0,
    });
  }
  manifest.sources.device_queues = {
    status: files.length > 0 ? "EXPORTED" : "NONE_FOUND",
    path: deviceQueuePath,
    files: summary,
    totalPendingOps: devicePendingOps.length,
  };
} else {
  manifest.sources.device_queues = {
    status: "NOT_PROVIDED",
    hint: "Run with --print-browser-snippet on each phone/laptop, then pass --device-queues=<folder>",
  };
}

// ---------------------------------------------------------------------
// 3. SUPABASE POSTGRESQL (Paginated to completion — ZERO row caps)
// ---------------------------------------------------------------------
async function exportSupabase() {
  const url = envFirst("SUPABASE_URL", "VITE_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_URL").replace(/\/+$/, "");
  const key = envFirst("SUPABASE_SERVICE_KEY", "SUPABASE_ANON_KEY", "VITE_SUPABASE_ANON_KEY", "NEXT_PUBLIC_SUPABASE_ANON_KEY");
  const keyType = process.env.SUPABASE_SERVICE_KEY ? "service_role" : key ? "anon_or_publishable" : "missing";

  if (!url || !key) {
    manifest.sources.supabase = {
      status: "SKIPPED_NO_ENV",
      reason: "Set SUPABASE_URL and SUPABASE_SERVICE_KEY (or SUPABASE_ANON_KEY) in environment to export Supabase.",
    };
    return;
  }

  const tables = [
    "students",
    "attendance_logs",
    "payments",
    "homework",
    "chat_messages",
    "system_configs",
    "parent_accounts",
    // Also probe legacy/target table names read-only
    "exams",
    "attendance",
  ];

  const pageSize = 1000;
  const counts = {};
  const errors = {};
  const tableRows = {};

  for (const table of tables) {
    const rows = [];
    let offset = 0;
    let totalHeader = null;
    try {
      while (true) {
        const res = await fetch(`${url}/rest/v1/${table}?select=*`, {
          method: "GET",
          headers: {
            apikey: key,
            Authorization: `Bearer ${key}`,
            Range: `${offset}-${offset + pageSize - 1}`,
            Prefer: "count=exact",
          },
        });
        if (res.status === 404 || res.status === 400) {
          const body = await res.text();
          if (table === "exams" || table === "attendance") {
            counts[table] = "TABLE_NOT_FOUND";
          } else {
            errors[table] = `HTTP ${res.status}: ${body.slice(0, 300)}`;
          }
          break;
        }
        if (!res.ok) {
          const body = await res.text();
          errors[table] = `HTTP ${res.status}: ${body.slice(0, 300)}`;
          break;
        }
        const cr = res.headers.get("content-range");
        if (cr && cr.includes("/")) {
          const totalPart = cr.split("/")[1];
          if (totalPart && totalPart !== "*") totalHeader = Number(totalPart);
        }
        const chunk = await res.json();
        if (!Array.isArray(chunk) || chunk.length === 0) break;
        rows.push(...chunk);
        if (chunk.length < pageSize) break;
        offset += pageSize;
      }

      if (counts[table] !== "TABLE_NOT_FOUND" && !errors[table]) {
        const sanitized =
          table === "system_configs"
            ? rows.map((r) => (r.id === "users" ? { ...r, config_value: "[REDACTED_USER_LIST]" } : r))
            : rows;
        const meta = writeJson(`supabase/${table}.json`, sanitized);
        manifest.filesWritten.push(meta);
        counts[table] = { fetched: rows.length, reportedTotal: totalHeader };
        tableRows[table] = rows;
      }
    } catch (e) {
      errors[table] = String(e?.message || e);
    }
  }

  // Normalize Supabase snapshot for conflict comparison
  if (tableRows.students) {
    const idToBarcode = new Map();
    const studentsMap = new Map();
    for (const r of tableRows.students) {
      const b = String(r.barcode || "").trim();
      if (r.id && b) idToBarcode.set(r.id, b);
      const ns = normalizeStudent(r);
      if (ns) studentsMap.set(ns.barcode, ns);
    }
    const attendanceMap = new Map();
    for (const a of tableRows.attendance_logs || []) {
      const b = String(a.barcode || idToBarcode.get(a.student_id) || "").trim();
      if (b && a.date_key) {
        attendanceMap.set(`${a.date_key}|${b}`, normalizeStatus(a.status));
      }
    }
    const paymentsMap = new Map();
    for (const p of tableRows.payments || []) {
      const b = String(idToBarcode.get(p.student_id) || "").trim();
      if (b && p.month_key) {
        paymentsMap.set(`${p.month_key}|${b}`, {
          amount: Number(p.amount_paid ?? 0),
          date: String(p.payment_date ?? "").slice(0, 10),
          note: String(p.notes ?? "").trim(),
        });
      }
    }
    normalizedSources.set("supabase", {
      students: studentsMap,
      attendance: attendanceMap,
      payments: paymentsMap,
      deletedBarcodes: new Set(),
      deletedPaymentKeys: new Set(),
      deletedAttendanceKeys: new Set(),
      platformMessagesCount: (tableRows.chat_messages || []).length,
      pendingWhatsAppCount: 0,
      usersCount: 0,
    });
  }

  manifest.sources.supabase = {
    status: Object.keys(errors).length === 0 ? "EXPORTED" : "PARTIAL_OR_ERROR",
    endpoint: url,
    keyType,
    counts,
    errors,
  };
}

// ---------------------------------------------------------------------
// 4. FIREBASE FIRESTORE (REST API paginated via pageToken)
// ---------------------------------------------------------------------
function readFirebaseAppletConfig() {
  const p = path.join(ROOT, "firebase-applet-config.json");
  if (!fs.existsSync(p)) return {};
  try {
    return JSON.parse(fs.readFileSync(p, "utf-8"));
  } catch {
    return {};
  }
}

function decodeFirestoreValue(val) {
  if (!val || typeof val !== "object") return val;
  if ("stringValue" in val) return val.stringValue;
  if ("integerValue" in val) return Number(val.integerValue);
  if ("doubleValue" in val) return Number(val.doubleValue);
  if ("booleanValue" in val) return val.booleanValue;
  if ("nullValue" in val) return null;
  if ("timestampValue" in val) return val.timestampValue;
  if ("arrayValue" in val) return (val.arrayValue.values || []).map(decodeFirestoreValue);
  if ("mapValue" in val) {
    const o = {};
    for (const [k, v] of Object.entries(val.mapValue.fields || {})) o[k] = decodeFirestoreValue(v);
    return o;
  }
  return val;
}

function decodeFirestoreDoc(d) {
  const id = String(d.name || "").split("/").pop();
  const data = {};
  for (const [k, v] of Object.entries(d.fields || {})) data[k] = decodeFirestoreValue(v);
  return { _docId: id, _updateTime: d.updateTime, ...data };
}

async function exportFirestore() {
  const fbCfg = readFirebaseAppletConfig();
  const projectId = envFirst("FIREBASE_PROJECT_ID", "VITE_FIREBASE_PROJECT_ID", "NEXT_PUBLIC_FIREBASE_PROJECT_ID") || fbCfg.projectId || "";
  const databaseId = envFirst("FIREBASE_DATABASE_ID") || fbCfg.firestoreDatabaseId || "(default)";
  const apiKey = envFirst("FIREBASE_API_KEY", "VITE_FIREBASE_API_KEY", "NEXT_PUBLIC_FIREBASE_API_KEY");
  const authToken = envFirst("FIREBASE_AUTH_TOKEN");

  if (!projectId) {
    manifest.sources.firestore = { status: "SKIPPED_NO_PROJECT_ID" };
    return;
  }

  const collections = [
    "system_state",
    "students",
    "attendance_records",
    "payment_records",
    "exam_records",
    "platform_messages",
    "notifications",
    "batch_operations",
    "live_events",
  ];

  const counts = {};
  const errors = {};
  const colDocs = {};

  for (const col of collections) {
    const docs = [];
    let pageToken = "";
    try {
      while (true) {
        const params = new URLSearchParams({ pageSize: "300" });
        if (pageToken) params.set("pageToken", pageToken);
        if (apiKey) params.set("key", apiKey);
        const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(databaseId)}/documents/${encodeURIComponent(col)}?${params.toString()}`;
        const headers = {};
        if (authToken) headers.Authorization = `Bearer ${authToken}`;
        const res = await fetch(endpoint, { method: "GET", headers });
        if (!res.ok) {
          const txt = await res.text();
          errors[col] = `HTTP ${res.status}: ${txt.slice(0, 260)}`;
          break;
        }
        const json = await res.json();
        const batch = (json.documents || []).map(decodeFirestoreDoc);
        docs.push(...batch);
        if (!json.nextPageToken) break;
        pageToken = json.nextPageToken;
      }
      if (!errors[col]) {
        const meta = writeJson(`firestore/${col}.json`, docs);
        manifest.filesWritten.push(meta);
        counts[col] = docs.length;
        colDocs[col] = docs;
      }
    } catch (e) {
      errors[col] = String(e?.message || e);
    }
  }

  if (colDocs.students?.length || colDocs.attendance_records?.length || colDocs.payment_records?.length) {
    const studentsMap = new Map();
    for (const s of colDocs.students || []) {
      const ns = normalizeStudent({ ...s, barcode: s.barcode || s._docId });
      if (ns) studentsMap.set(ns.barcode, ns);
    }
    const attendanceMap = new Map();
    for (const a of colDocs.attendance_records || []) {
      const dateKey = a.dateKey || a.date_key || String(a._docId || "").split("_")[0];
      const barcode = String(a.barcode || String(a._docId || "").split("_").slice(1).join("_")).trim();
      if (dateKey && barcode) {
        attendanceMap.set(`${dateKey}|${barcode}`, normalizeStatus(a.status));
      }
    }
    const paymentsMap = new Map();
    for (const p of colDocs.payment_records || []) {
      const monthKey = p.monthKey || p.month || String(p._docId || "").split("_")[0];
      const barcode = String(p.barcode || String(p._docId || "").split("_").slice(1).join("_")).trim();
      if (monthKey && barcode) {
        paymentsMap.set(`${monthKey}|${barcode}`, {
          amount: Number(p.amount ?? p.amount_paid ?? 0),
          date: String(p.date ?? "").slice(0, 10),
          note: String(p.note ?? p.notes ?? "").trim(),
        });
      }
    }
    normalizedSources.set("firestore", {
      students: studentsMap,
      attendance: attendanceMap,
      payments: paymentsMap,
      deletedBarcodes: new Set(),
      deletedPaymentKeys: new Set(),
      deletedAttendanceKeys: new Set(),
      platformMessagesCount: (colDocs.platform_messages || []).length,
      pendingWhatsAppCount: 0,
      usersCount: 0,
    });
  }

  manifest.sources.firestore = {
    status: Object.keys(errors).length === 0 ? "EXPORTED" : "PARTIAL_OR_ERROR",
    projectId,
    databaseId,
    counts,
    errors,
  };
}

// ---------------------------------------------------------------------
// 5. FIREBASE REALTIME DATABASE (REST .json read-only)
// ---------------------------------------------------------------------
async function exportRtdb() {
  const dbUrl = envFirst("FIREBASE_DATABASE_URL", "VITE_FIREBASE_DATABASE_URL", "NEXT_PUBLIC_FIREBASE_DATABASE_URL").replace(/\/+$/, "");
  if (!dbUrl) {
    manifest.sources.firebase_rtdb = {
      status: "SKIPPED_NO_DATABASE_URL",
      note: "firebase-applet-config.json has no databaseURL. Set FIREBASE_DATABASE_URL if RTDB is active in production.",
    };
    return;
  }
  const authToken = envFirst("FIREBASE_AUTH_TOKEN");
  try {
    const endpoint = authToken ? `${dbUrl}/.json?auth=${encodeURIComponent(authToken)}` : `${dbUrl}/.json`;
    const res = await fetch(endpoint, { method: "GET" });
    if (!res.ok) {
      const txt = await res.text();
      manifest.sources.firebase_rtdb = { status: "ERROR", error: `HTTP ${res.status}: ${txt.slice(0, 260)}` };
      return;
    }
    const data = await res.json();
    const meta = writeJson("firebase_rtdb/root.json", data);
    manifest.filesWritten.push(meta);
    manifest.sources.firebase_rtdb = {
      status: "EXPORTED",
      databaseUrl: dbUrl,
      topLevelKeys: data && typeof data === "object" ? Object.keys(data) : [],
    };
  } catch (e) {
    manifest.sources.firebase_rtdb = { status: "ERROR", error: String(e?.message || e) };
  }
}

// ---------------------------------------------------------------------
// 6. CROSS-SOURCE CONFLICT RECONCILIATION
// ---------------------------------------------------------------------
function buildConflictsReport() {
  const sourceNames = Array.from(normalizedSources.keys());
  const report = {
    generatedAt: new Date().toISOString(),
    comparedSources: sourceNames,
    summaryCounts: {},
    studentConflicts: {
      missingInSomeSources: [],
      fieldMismatches: [],
      tombstoneConflicts: [],
    },
    attendanceConflicts: {
      missingCountsByPair: {},
      statusMismatchesSample: [],
      totalStatusMismatches: 0,
    },
    paymentConflicts: {
      missingCountsByPair: {},
      amountMismatches: [],
      totalAmountMismatches: 0,
    },
    devicePendingOpsCount: devicePendingOps.length,
    resolutionPolicy: "NO AUTO-RESOLUTION APPLIED. Human owner decides how every conflict is resolved.",
  };

  for (const name of sourceNames) {
    const s = normalizedSources.get(name);
    report.summaryCounts[name] = {
      students: s.students.size,
      attendanceRecords: s.attendance.size,
      paymentRecords: s.payments.size,
      deletedBarcodes: s.deletedBarcodes.size,
      deletedAttendanceKeys: s.deletedAttendanceKeys.size,
      deletedPaymentKeys: s.deletedPaymentKeys.size,
    };
  }

  // Union of all students
  const allBarcodes = new Set();
  for (const s of normalizedSources.values()) {
    for (const b of s.students.keys()) allBarcodes.add(b);
  }

  for (const b of allBarcodes) {
    const presentIn = [];
    const missingIn = [];
    const deletedIn = [];
    for (const name of sourceNames) {
      const s = normalizedSources.get(name);
      if (s.students.has(b)) presentIn.push(name);
      else missingIn.push(name);
      if (s.deletedBarcodes.has(b)) deletedIn.push(name);
    }
    if (missingIn.length > 0) {
      report.studentConflicts.missingInSomeSources.push({ barcode: b, presentIn, missingIn });
    }
    if (deletedIn.length > 0 && presentIn.length > 0) {
      report.studentConflicts.tombstoneConflicts.push({ barcode: b, aliveIn: presentIn, deletedIn });
    }
    if (presentIn.length >= 2) {
      const fields = ["name", "groupGrade", "groupDays", "phone", "parentPhone", "customMonthlyFee", "totalAttendanceDays", "totalAbsentDays"];
      const diffs = {};
      for (const f of fields) {
        const vals = {};
        for (const name of presentIn) {
          vals[name] = normalizedSources.get(name).students.get(b)?.[f] ?? null;
        }
        const unique = new Set(Object.values(vals).map((v) => String(v ?? "")));
        if (unique.size > 1) diffs[f] = vals;
      }
      if (Object.keys(diffs).length > 0) {
        report.studentConflicts.fieldMismatches.push({ barcode: b, diffs });
      }
    }
  }

  // Pairwise missing counts + status/amount mismatches
  for (let i = 0; i < sourceNames.length; i++) {
    for (let j = i + 1; j < sourceNames.length; j++) {
      const aName = sourceNames[i];
      const bName = sourceNames[j];
      const a = normalizedSources.get(aName);
      const b = normalizedSources.get(bName);
      const pairKey = `${aName}__vs__${bName}`;

      let attOnlyA = 0;
      let attOnlyB = 0;
      for (const [k, vA] of a.attendance.entries()) {
        if (!b.attendance.has(k)) attOnlyA++;
        else {
          const vB = b.attendance.get(k);
          if (vA !== vB) {
            report.attendanceConflicts.totalStatusMismatches++;
            if (report.attendanceConflicts.statusMismatchesSample.length < 200) {
              report.attendanceConflicts.statusMismatchesSample.push({ key: k, [aName]: vA, [bName]: vB });
            }
          }
        }
      }
      for (const k of b.attendance.keys()) if (!a.attendance.has(k)) attOnlyB++;
      report.attendanceConflicts.missingCountsByPair[pairKey] = { [`onlyIn_${aName}`]: attOnlyA, [`onlyIn_${bName}`]: attOnlyB };

      let payOnlyA = 0;
      let payOnlyB = 0;
      for (const [k, pA] of a.payments.entries()) {
        if (!b.payments.has(k)) payOnlyA++;
        else {
          const pB = b.payments.get(k);
          if (pA.amount !== pB.amount) {
            report.paymentConflicts.totalAmountMismatches++;
            report.paymentConflicts.amountMismatches.push({
              key: k,
              [aName]: pA,
              [bName]: pB,
            });
          }
        }
      }
      for (const k of b.payments.keys()) if (!a.payments.has(k)) payOnlyB++;
      report.paymentConflicts.missingCountsByPair[pairKey] = { [`onlyIn_${aName}`]: payOnlyA, [`onlyIn_${bName}`]: payOnlyB };
    }
  }

  return report;
}

async function main() {
  if (!skipRemote) {
    await exportSupabase();
    await exportFirestore();
    await exportRtdb();
  } else {
    manifest.sources.supabase = { status: "SKIPPED_LOCAL_ONLY" };
    manifest.sources.firestore = { status: "SKIPPED_LOCAL_ONLY" };
    manifest.sources.firebase_rtdb = { status: "SKIPPED_LOCAL_ONLY" };
  }

  const conflicts = buildConflictsReport();
  manifest.filesWritten.push(writeJson("conflicts_report.json", conflicts));
  writeJson("manifest.json", manifest);

  // Print concise, PII-free summary
  console.log("=== PHASE 0 READ-ONLY EXPORT SUMMARY ===");
  console.log("Output directory:", path.relative(ROOT, outDir));
  console.log("Sources:");
  for (const [k, v] of Object.entries(manifest.sources)) {
    console.log(`  - ${k}: ${v.status}`, v.counts ? JSON.stringify(v.counts) : v.reason || v.note || v.hint || "");
  }
  console.log("Conflicts:");
  console.log("  - Students missing in some sources:", conflicts.studentConflicts.missingInSomeSources.length);
  console.log("  - Student field mismatches:", conflicts.studentConflicts.fieldMismatches.length);
  console.log("  - Student tombstone conflicts (alive vs deleted):", conflicts.studentConflicts.tombstoneConflicts.length);
  console.log("  - Attendance missing counts:", JSON.stringify(conflicts.attendanceConflicts.missingCountsByPair));
  console.log("  - Attendance status mismatches:", conflicts.attendanceConflicts.totalStatusMismatches);
  console.log("  - Payment missing counts:", JSON.stringify(conflicts.paymentConflicts.missingCountsByPair));
  console.log("  - Payment amount mismatches:", conflicts.paymentConflicts.totalAmountMismatches);
  console.log("  - Unsynced device queue ops:", conflicts.devicePendingOpsCount);
}

main().catch((err) => {
  console.error("Export script failed:", err?.message || err);
  process.exit(1);
});
