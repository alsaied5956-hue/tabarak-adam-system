# Security Summary

**Reviewed Files**: 22 (client, server, workflows, migrations, and scripts)
**Issues Resolved**: 6 (plus 2 dependency advisories and 2 external follow-ups clearly noted)

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Unsanitized Printable HTML | `src/components/StudentExamsHistoryModal.tsx` | 327–441 | Student names, barcodes, exam titles, and notes were interpolated directly into HTML written to a popup window. | High | Fixed | Added `escapeHtml()` escaping `&`, `<`, `>`, `"`, `'` on every dynamic value and severed `printWindow.opener = null`. |
| Unsanitized Print Title | `src/utils/print.ts` | 19–26 | Dynamic print titles were inserted into `<title>` without HTML escaping, and popup opener stayed attached. | Medium | Fixed | Escaped title via `escapeHtmlText()` and set `printWindow.opener = null`. |
| Hardcoded Fallback Key | `src/utils/envConfig.ts` | 89 | A literal Firebase web API key fallback was embedded directly in source code. | Medium | Fixed | Removed literal fallback string; reads strictly from env vars or applet config. Also fixed misleading Supabase config source log. |
| Wildcard CORS on API Routes | `server.ts` | 548–556 | Express responded with `Access-Control-Allow-Origin: *` across all routes including authenticated endpoints, and lacked baseline headers. | High | Fixed | Replaced wildcard CORS with strict same-origin / `ALLOWED_ORIGINS` allowlist check and added `X-Content-Type-Options: nosniff` and `Referrer-Policy: strict-origin-when-cross-origin`. |
| Oversized Spreadsheet Import | `src/utils/excel.ts` | 300–321 | Uploaded spreadsheets were passed directly to SheetJS without size, extension, or row-count bounds. | Medium | Fixed | Added `.xlsx`/`.xls`/`.csv` check, 10 MB size cap, and 20,000-row limit (`sheetRows`). |
| Exposed Internal Handover PDF & Legacy Scripts | `public/system_handover_ar.pdf`, `scripts/*.cjs` | — | An internal 864 KB handover PDF sat in `public/` (publicly downloadable), and 5 legacy `.cjs` scripts contained old hardcoded Supabase URL/keys and a destructive wipe helper. | High | Fixed | Safely quarantined all of them into gitignored `exports/archived_docs/` and `exports/archived_legacy_scripts/` (zero active files deleted permanently). |

### Needs Follow-Up (External / Dependency Actions)
| Area | Package / Location | Notes |
|---|---|---|
| Dependency Audit (`bun audit`) | `xlsx@0.18.5` (2 High) | Frozen npm version of SheetJS has Prototype Pollution & ReDoS advisories; mitigated with file/row limits now, plan replacement with `exceljs` or SheetJS CDN tarball. |
| Dependency Audit (`bun audit`) | `@grpc/grpc-js@1.9.16` (1 High, 1 Low) | Transitive via `firebase` (scheduled for removal after full Supabase cutover & reconciliation). |
| Git History & Secrets | Old repo commits | Run `git-filter-repo` if the repository was ever shared with old `centerBackup.json` or legacy credentials. |
| Parent Sign-In & Live SQL | Supabase Dashboard | Choose parent auth method and confirm Phase 2 + Phase 3 SQL migrations plus GitHub backup secrets (`SUPABASE_DB_URL`, `BACKUP_PASSPHRASE`). |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| Staff Authentication | `src/utils/auth.ts` | Real Supabase Auth only; offline fallback caches minimal non-password profile in IndexedDB and is cleared on sign-out. |
| Browser Storage | `src/utils/storage.ts`, `src/services/offlineOutbox.ts` | Student, attendance, payment, and queue records persist strictly in IndexedDB (zero student blobs written to `localStorage`). |
| Encrypted Backups | `.github/workflows/daily-backup.yml`, `scripts/backupCrypto.mjs`, `src/utils/backupExporter.ts` | Secrets stay in GitHub/server env, backups encrypt with AES-256 + PBKDF2/scrypt, and verification runs read-only with SHA-256 checks. |
| Backend Route Gate | `server.ts` | Protected `/api/*` routes require verified Supabase JWT + active `staff_profiles` record and fail closed when unconfigured. |

## PoC Verification

### 1. Printable Report HTML Injection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsanitized HTML Rendering |
| Impact | High |
| Affected File | `src/components/StudentExamsHistoryModal.tsx:320-444` |
| Test Scenario | Student note or name set to `<img src=x onerror=alert(1)>` printed via report card. |

#### How It Was Fixed
Added `escapeHtml()` to encode all HTML control characters before writing markup, and cleared `printWindow.opener = null`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `<img src=x onerror=alert(1)>` arrives via `student.name` / `e.notes` | Passed into `handlePrint()` |
| 2 | Reaches `escapeHtml(val)` at `src/components/StudentExamsHistoryModal.tsx:320` | Encoded to `&lt;img src=x onerror=alert(1)&gt;` |
| 3 | Rendered inside popup document with `opener = null` | **Handled Safely (plain text, zero script execution)** |

#### Conclusion
**Fix Verified** - Untrusted student/exam text can no longer break out of HTML context or execute script inside the print window.

### 2. Cross-Origin API Request to Authenticated Server Routes
#### Summary
| Field | Value |
|---|---|
| Issue Type | Permissive Cross-Origin Access |
| Impact | High |
| Affected File | `server.ts:547-580` |
| Test Scenario | Browser request with `Origin: https://evil.example` sent to `/api/health` or protected `/api/*` route (`OPTIONS` preflight). |

#### How It Was Fixed
Replaced `Access-Control-Allow-Origin: *` with an explicit match against `ALLOWED_ORIGINS` or the request host, and returned HTTP `403` on disallowed `OPTIONS` preflights.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request with `Origin: https://evil.example` enters Express middleware | Origin inspected against `configuredOrigins` and `reqHost` |
| 2 | Neither matches → `isAllowedOrigin` stays `false` | `Access-Control-Allow-Origin` header is omitted |
| 3 | `OPTIONS` preflight hits `return res.sendStatus(403)` | **Handled Safely (blocked cross-origin preflight)** |

#### Conclusion
**Fix Verified** - Third-party origins can no longer receive wildcard CORS access to server API routes.
