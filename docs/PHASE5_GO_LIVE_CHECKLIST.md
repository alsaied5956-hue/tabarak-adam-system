# Phase 5 — Production Go-Live Checklist & Decommissioning Plan

## 1. Cloudflare Pages Deployment (Free Tier)
1. Connect your **private** GitHub repository to **Cloudflare Pages → Create a project**.
2. Build settings:
   - **Framework preset:** Vite
   - **Build command:** `npx vite build` *(frontend-only static bundle — avoids bundling `server.ts` on Pages)*
   - **Build output directory:** `dist`
3. Environment variables (Production & Preview):
   - `VITE_SUPABASE_URL` = your live Supabase project URL (`https://qbjqssaskrnpsllnjtqz.supabase.co`)
   - `VITE_SUPABASE_ANON_KEY` = your Supabase **anon/publishable** key (**NEVER** `service_role`!)
4. `public/_redirects` and `public/_headers` are already included for SPA routing, security headers, immutable `/assets/*` caching, and `no-cache` on `/sw.js` and `/index.html`.

## 2. Pre-Launch Verification Gates (Must All Pass Before Cutover)
- [ ] **Supabase SQL migrations executed in order:**
  - `20261225_001_phase1_security_rls.sql` (live & verified via admin login)
  - `20261225_002_phase2_data_model.sql`
  - `20261225_003_phase3_offline_sync.sql`
- [ ] **GitHub Actions daily encrypted backup verified:**
  - Added `SUPABASE_DB_URL` and `BACKUP_PASSPHRASE` (16+ chars, saved in password manager) in GitHub Secrets.
  - Ran **Daily Encrypted Supabase Backup** manually once → confirmed green run & artifact download.
- [ ] **Real-device offline test (2 phones):**
  - Open app online, sign in as staff, wait for initial sync.
  - Turn ON Airplane Mode → reopen app → scan 5 test barcodes → verify pending count increases in Navbar / SyncStatusBar.
  - Turn OFF Airplane Mode → verify all 5 confirm automatically, pending count drops to `0`, and both phones show the exact same records.
- [ ] **In-app backup export & verify drill:**
  - As admin, download an encrypted backup (`.enc.json`) from **Settings**, then run **اختر ملف للفحص** with the passphrase → confirm `✅ الفحص ناجح`.
- [ ] **Optional PWA polish:** generate PNG `192x192`, `512x512`, and `180x180` (`apple-touch-icon.png`) icons from `public/icon.svg` for iOS Safari / Android home-screen install score.

## 3. Safe Firebase & Express Sync Hub Decommissioning (AFTER Cutover Only!)
Do **NOT** remove Firebase or `server.ts` until ALL items below pass:
1. Export final snapshot from Firebase (if any live records still exist there) and reconcile row counts against Supabase (`students`, `attendance_logs`, `payments`, `exams`).
2. Operate on **Supabase as primary** for **48 hours** with zero unexplained diffs or outbox failures.
3. Keep Firebase **read-only for 14 days** as a cold safety net.
4. Only then remove:
   - `firebase` dependency from `package.json` (this also clears the `@grpc/grpc-js` audit findings)
   - Legacy Firebase files (`src/utils/firebase.ts`, `firebaseRealtime.ts`, `dualSync.ts`, `liveEventStream.ts`, `firestoreScalability.ts`, `smartSyncBatcher.ts`)
   - Legacy Express Firestore sync loop inside `server.ts`

## 4. Known Deferred Improvements (Non-Blocking for Safe Launch)
- **Bundle size optimization:** Current main bundle `dist/assets/index-*.js` is ~2.8 MB because all tabs, `firebase`, and `xlsx` load eagerly. Splitting tabs with `React.lazy()` and removing `firebase` post-cutover will reduce initial phone download sharply.
- **Replace `xlsx@0.18.5`:** Current npm version has 2 SheetJS advisories (mitigated with `.xlsx/.xls/.csv` check, 10 MB limit, and 20,000-row cap in `src/utils/excel.ts`). Plan future swap to `exceljs` or SheetJS CDN tarball.
- **Git history scrub:** If old commits ever contained `centerBackup.json` or legacy credentials, rewrite history with `git-filter-repo` and rotate old keys.
- **Parent portal sign-in method:** Decide between email/password, Magic Link, or barcode + phone + PIN before enabling parent accounts in production.

## 5. Emergency Rollback Plan
- Every SQL migration has a companion `*_rollback.sql` inside `supabase/migrations/`.
- Cloudflare Pages keeps instant rollback to any previous deployment under **Deployments → Rollback**.
- Daily encrypted `pg_dump` artifacts stay recoverable for 30 days in GitHub Actions (see `docs/BACKUP_RUNBOOK.md`).
