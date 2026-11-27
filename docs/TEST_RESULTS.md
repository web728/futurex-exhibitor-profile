# Test Results (actual runs)

Run date: 2026-11-26 (Phase 2 / v1.0) · Windows 11 · Node.js 24.20.0 · npm 11.19 · MongoDB 8.2.6 (mongodb-memory-server 11.4.0) · Microsoft Edge (Playwright channel `msedge`).

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` | **Pass** – 0 errors, 0 warnings |
| Typecheck | `npm run typecheck` | **Pass** – 0 errors (TypeScript 5.9.3, strict) |
| Unit tests | `npx vitest run --project unit` | **34 / 34 passed** (3 files) |
| Integration tests | `npx vitest run --project integration` | **50 / 50 passed** (6 files, in-memory MongoDB) |
| Production build | `npm run build` | **Pass** – no warnings; build traces contain no private reference files |
| E2E | `npm run test:e2e` | **22 passed, 1 skipped** – desktop 16 (+1 skip), mobile 2, tablet 2. The skip is intentional (drawer test runs only on touch viewports). |
| Demo DB migration | automatic at start + `npm run migrate` | Applied once (`2026-11-26-phase2-refinement`); re-run reports "No pending migrations"; 8 companies, 4 submissions, 1 pass intact |
| Clean install from ZIP | `npm ci`, lint, typecheck, test, build in an empty folder | **Pass** – 664 packages installed; lint 0; typecheck 0; 84/84 tests; build compiled |

## Phase 2 regression coverage
| Requirement | Test |
|---|---|
| Live Demonstration removed; legacy records parse and validate | `unit/text-sanitize.test.ts` |
| Machinery: multiple items, Not Required, no approval, not in queue, counts as complete | `integration/modules.test.ts`, `e2e/admin.spec.ts`, `e2e/exhibitor.spec.ts` |
| Migration: legacy machinery normalised, history kept, provisional schedule/deadlines applied, idempotent, admin changes preserved | `integration/migrations.test.ts` |
| Super admin edits visitor timings; limited admin cannot | `e2e/admin.spec.ts` |
| Provisional schedule shown, no "To be announced" | `e2e/exhibitor.spec.ts` |
| Pro forma statement shown; no image disclaimers | `e2e/exhibitor.spec.ts` |
| GST: furniture 4,100 + 738 = 4,838; power 1 + 7 kW = 24,000 + 4,320 = 28,320 | unit, integration and E2E |
| Private files and documents: 404 for foreign assets, 403 for reports, 400 for unreleased certificate; cross-site upload blocked | `e2e/exhibitor.spec.ts`, `e2e/admin.spec.ts`, `integration/accounts-access.test.ts` |
| Auth, invites, reset, lockout, deactivation; limited-admin restrictions; passes/QR/revocation; reports and XLSX injection; outbox honesty | earlier suites (all still passing) |

## Defects found and fixed in Phase 2
1. Settings-page section list lost an entry during editing (TypeScript error) – fixed.
2. Two integration assertions expected the old British spelling – updated to the intentional new wording.
3. A bulk text edit corrupted six files (character substitution); five were restored from the Phase 1 backup and re-edited, the settings page was repaired and verified word-by-word against the backup.
4. Dashboard used `Date.now()` during render (lint purity rule) – replaced with the derived overdue flag.
5. Inline PDF viewing was blocked by the sandboxed download CSP – PDFs now use a viewer-compatible policy.

## Not verified (no credentials / service available)
Real SendGrid delivery, real S3 bucket, AI Sense WhatsApp (not implemented – documentation pending), antivirus scanning, load testing, screen-reader audit.
