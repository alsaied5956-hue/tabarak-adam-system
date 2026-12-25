# Backup & Disaster Recovery Runbook (Free Tier, 3-2-1 Strategy)

## 1. Architecture Overview (Zero Paid Services Required)
- **Automated daily off-Supabase backup:** `.github/workflows/daily-backup.yml` runs daily at `02:00 UTC` (`04:00 AM` Cairo time) via GitHub Actions on your private repository.
- **Encryption before storage:** Every `pg_dump` file is encrypted with **AES-256-CBC + PBKDF2 (200,000 iterations)** using `BACKUP_PASSPHRASE`. The unencrypted dump is deleted immediately before uploading the artifact.
- **In-app manual encrypted backup:** Admins can download an **AES-256-GCM** encrypted snapshot (`.enc.json`) directly from **Settings → النسخ الاحتياطي المشفر والتحقق من السلامة**, and verify any backup file without touching live data.
- **3-2-1 Rule:**
  - **3 copies:** Live Supabase DB + daily GitHub Actions encrypted artifact (30-day retention) + weekly/monthly downloaded encrypted file.
  - **2 media/providers:** Supabase + GitHub Artifacts / Google Drive (or local encrypted USB).
  - **1 off-site copy:** Google Drive (free 15 GB) or Backblaze B2 / external drive kept offline.

## 2. One-Time GitHub Secrets Setup
In your **private** GitHub repository go to **Settings → Secrets and variables → Actions → New repository secret** and add:
1. `SUPABASE_DB_URL`
   - Copy from **Supabase Dashboard → Connect → Transaction/Session pooler or Direct connection URI** (`postgresql://postgres...`).
   - Do **not** commit this value anywhere in the repo or `.env`.
2. `BACKUP_PASSPHRASE`
   - A strong random passphrase (at least **16+ characters**).
   - Store a copy in a password manager (e.g., Bitwarden Free). **Without this passphrase, backups cannot be decrypted.**

Then open **Actions → Daily Encrypted Supabase Backup → Run workflow** to verify the first run succeeds.

## 3. Verifying a Backup File (Read-Only)
### Option A — In the App
Open **Settings → النسخ الاحتياطي المشفر والتحقق من السلامة → اختر ملف للفحص** (enter the passphrase for `.enc.json` files). This checks SHA-256 hashes, row counts, duplicate student barcodes, and orphan `student_id` references without modifying any live data.

### Option B — CLI (`verifyBackup.mjs`)
```bash
# Plain JSON backup
node scripts/verifyBackup.mjs path/to/backup.json

# Encrypted CLI backup
BACKUP_PASSPHRASE="your-passphrase" node scripts/verifyBackup.mjs path/to/backup.enc.json
```

### Option C — Decrypt & Inspect a GitHub Actions `pg_dump` Artifact
```bash
# 1. Verify SHA-256
sha256sum -c supabase_YYYYMMDDTHHMMSSZ.dump.enc.sha256

# 2. Decrypt to a temporary file
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
  -in supabase_YYYYMMDDTHHMMSSZ.dump.enc \
  -out restore_test.dump \
  -pass env:BACKUP_PASSPHRASE

# 3. Inspect contents (read-only)
pg_restore --list restore_test.dump
```

## 4. Quarterly Restore Drill (NEVER Test on Production!)
1. Create a **temporary new free Supabase project** (or local PostgreSQL container).
2. Restore into the **empty test database only**:
   ```bash
   pg_restore --no-owner --no-privileges --clean --if-exists \
     -d "$TEST_SUPABASE_DB_URL" restore_test.dump
   ```
3. Verify table counts match the artifact's `toc_*.txt` and live totals:
   - `students`, `attendance_logs`, `payments`, `exams`, `homework`, `group_schedules`, `staff_profiles`.
4. Confirm net payments sum (credits minus reversals) and test logging in with an admin test account.
5. Delete `restore_test.dump` from disk and pause/delete the temporary test project.

## 5. Security Rules
- Never commit `backups/`, `*.dump`, `*.enc`, or `*.sql.gz` (already blocked by `.gitignore`).
- Keep your GitHub repository **private**.
- Rotate `BACKUP_PASSPHRASE` annually and store old passphrases in your password manager until old archives expire.
