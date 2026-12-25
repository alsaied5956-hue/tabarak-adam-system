/**
 * scripts/testPhase5Readiness.mjs
 *
 * Final production readiness & Cloudflare Pages deployment check suite.
 */

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
let passed = 0;

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), "utf8");
}

function test(name, fn) {
  fn();
  passed += 1;
  console.log(`PASS: ${name}`);
}

test("1. Cloudflare Pages _redirects SPA rule is configured", () => {
  const redir = read("public/_redirects");
  assert.ok(redir.includes("/index.html") && redir.includes("200"));
});

test("2. Cloudflare Pages _headers security & cache rules are configured", () => {
  const hdr = read("public/_headers");
  assert.ok(hdr.includes("X-Content-Type-Options: nosniff"));
  assert.ok(hdr.includes("Referrer-Policy: strict-origin-when-cross-origin"));
  assert.ok(hdr.includes("immutable"));
  assert.ok(hdr.includes("/sw.js") && hdr.includes("no-store"));
});

test("3. Web App Manifest is complete with icon", () => {
  const manifest = JSON.parse(read("public/manifest.json"));
  assert.equal(manifest.id, "/");
  assert.equal(manifest.start_url, "/");
  assert.equal(manifest.scope, "/");
  assert.equal(manifest.display, "standalone");
  assert.ok(Array.isArray(manifest.icons) && manifest.icons.length > 0);
  assert.ok(fs.existsSync(path.join(ROOT, "public/icon.svg")));
});

test("4. No internal PDFs or legacy seed data remain in public/ or src/data/", () => {
  const pubFiles = fs.readdirSync(path.join(ROOT, "public"));
  assert.equal(pubFiles.some((f) => f.endsWith(".pdf")), false, "Internal PDF must not be in public/");
  assert.equal(fs.existsSync(path.join(ROOT, "src/data/centerBackup.json")), false);
});

test("5. Service worker bypasses /api/ and supabase.co", () => {
  const sw = read("public/sw.js");
  assert.ok(sw.includes('"/api/"'));
  assert.ok(sw.includes('"supabase.co"'));
});

test("6. All 3 phased SQL migrations and rollback files exist", () => {
  for (const base of [
    "20261225_001_phase1_security_rls",
    "20261225_002_phase2_data_model",
    "20261225_003_phase3_offline_sync",
  ]) {
    assert.ok(fs.existsSync(path.join(ROOT, `supabase/migrations/${base}.sql`)));
    assert.ok(fs.existsSync(path.join(ROOT, `supabase/migrations/${base}_rollback.sql`)));
  }
});

test("7. Docs, runbook, security walkthrough & backup workflow exist", () => {
  assert.ok(fs.existsSync(path.join(ROOT, "docs/BACKUP_RUNBOOK.md")));
  assert.ok(fs.existsSync(path.join(ROOT, "docs/PHASE5_GO_LIVE_CHECKLIST.md")));
  assert.ok(fs.existsSync(path.join(ROOT, ".github/workflows/daily-backup.yml")));
  assert.ok(fs.existsSync(path.join(ROOT, "walkthrough.md")));
});

console.log(`\nALL ${passed} PHASE 5 READINESS TESTS PASSED`);
