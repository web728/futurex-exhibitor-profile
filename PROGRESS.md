# Futurex Exhibitor Connect — Progress & Audit

## 1. Repository audit (2026-11-26, before any change)

| Item | Finding |
|---|---|
| Source code | None. Folder held only handover + reference files. No git repo, no package.json. |
| Handover | `CLAUDE.md`, `REQUIREMENTS.md`, `CONFIG.json` (root). All read in full. |
| `Odisha Mining Manual 2025.pdf` | 14 pages. Section 12 shell facilities table (9-12 / 15-18 / 20-36 m²), fascia rules (Helvetica cut-out, no logo), possession procedure (full payment + authorisation letter + approved design), stand construction rules, gate/exit pass only after dues settled, goods-removal pass, live demo rules, electrical rules. Contains 2025 dates and historical contacts. |
| `3rd Odisha Mining_FORM - A_Fludio.pdf` | Filled shell form: fascia 30-char grid + furniture catalogue with unit prices (matches CONFIG.json). Item 9 label incomplete ("TV with"). Contains a real exhibitor's details and stamp → sample data, **not** reused. |
| `3rd Odisha Mining_FORM - B_2025PPL.pdf` | Bare-scheme fabricator registration, ₹25,000 refundable deposit per stall, **old bank details**, 2025 schedule, 12 ft height (overridden to 10 ft indoor), fabrication rules. Filled by a real exhibitor → not reused. |
| `Electricity form - Schwing.pdf` | 2024 filled example: 1 kW build-up + 7 kW show = 8 kW × ₹3,000 = ₹24,000 (no day multiplier despite "per day" label). GST 18 % note. **Old bank details.** |
| `Form A- Plus Engineers.docx` | Free catalogue entry form: exhibiting firm, Principal / Agent / Nepal Office, represented company, 50-word description and products. Real company data → not reused. |
| `Condensed Brand Guidelines Mining-2.pdf` | 2027 sheet: #202222, #FAA819, #3A3A3A, #6F7070, Montserrat + Anton, silhouettes, black/yellow fillers, no fluid shapes. Some extracted text says 2024 (stale) – 2027 visual used. |
| Logos | Copied byte-for-byte to `public/brand/` (SHA-256 verified by a unit test). |
| Toolchain | Node 24.20, npm 11.19. No MongoDB, Docker, git or Python installed → `mongodb-memory-server` for dev/tests, Playwright with installed Edge. |

## 2. Checklist

Legend: [x] implemented and covered by automated tests or a verified manual run · [~] implemented, not verifiable here · [ ] not done.

### Phase 1 — Foundation / auth / database
- [x] Next.js 16 App Router + TypeScript strict + Tailwind 4; Montserrat/Anton self-hosted (OFL, @fontsource)
- [x] Mongoose models with event/company scoped indexes & unique constraints (18 collections)
- [x] Auth.js v5 credentials, Argon2id, JWT + DB session-version revocation
- [x] Invites (72 h single-use hashed), resend/revoke, temporary password + forced change, email reset
- [x] Mongo-backed rate limiting, lockout, audit log with redaction

### Phase 2 — Exhibitor modules
- [x] Central profile + stall (enter once, admin confirms/corrects, duplicate flag, applicability flags)
- [x] Catalogue / marketing (50-word limits, assets, consent & withdrawal, checklist progress)
- [x] Fascia (shell only, uppercase, ≤30 non-space, live preview, printing report)
- [x] Shell facilities from config (provisional 45/54, admin allocation for unmatched)
- [x] Furniture (all schemes, GST 18 %, snapshots, Not required, illustrative images)
- [x] Power (single + three phase, build-up/show, multiply once, decimals)
- [x] Bare design & fabrication (PDF < 5 MB, 10 ft indoor, declaration by terms version, approval, deposit info)
- [x] Machinery + live demo approval, 3 m indoor technical review flag, "No machinery"
- [x] Badges (ceil(area×2/9), override)
- [x] Possession authorisation (payment + design prerequisites)

### Phase 3 — Admin / approvals
- [x] Overview, exhibitor list (search/filter/paginate), detail, profile/stall corrections, admin edit with reason
- [x] Bulk create (single / pasted / XLSX + template) with validation, dedupe, preview
- [x] Approvals queue (design, live demo, possession, passes) bound to revision/version
- [x] Deadline locks, per-company unlock with reason/expiry (max 30 days), revoke
- [x] Limited admin vs super admin permissions (services + UI)

### Phase 4 — Passes / exports
- [x] Material entry pass (atomic numbering, versions, QR, PDF)
- [x] Temporary removal pass; exit pass locked until clearance release, prefilled, reconciliation warnings
- [x] Admin-only QR verification page (stale/revoked/forged → invalid)
- [x] Bonafide certificate + possession authorisation PDFs (no signatures)
- [x] 15 reports × XLSX/PDF × individual/selected/consolidated; media ZIP with manifest

### Phase 5 — Communications / settings
- [x] In-app notifications, durable outbox with idempotency/retry/backoff, local email adapter
- [~] SendGrid adapter (official SDK; not tested without credentials)
- [~] AI Sense WhatsApp – placeholder adapter that records "skipped" (documentation pending; no endpoint invented)
- [x] Announcements/reminders (all/selected), delivery log, marketing opt-out
- [x] Support page (contacts, venue/map, schedule, FAQ, rules, service directory; only verified+published shown)
- [x] Super-admin configuration (rates, GST, deposit, height, deadlines, shell bands, terms, contacts, services, schedule, FAQ, venue, tagline, catalogue incl. images/reorder)

### Phase 6 — Security / testing / docs
- [x] 33 unit + 44 integration tests passing
- [x] 16 E2E passing (+1 intentional skip) on Edge, desktop and mobile viewports
- [x] Lint, typecheck, production build clean
- [x] README, DEPLOYMENT, BACKUP, TEST_RESULTS, DECISIONS, .env.example, bootstrap & demo seed
- [~] S3 storage adapter (not tested against a bucket)
- [ ] Antivirus scanning (no scanner available – documented)

## 3. Remaining blockers / owner inputs needed
1. 2027 deadlines, schedule dates, venue map link, support email and verified contacts (all configurable in Settings; nothing published until set).
2. Admin emails for the super admin and three limited admins (bootstrap + Admin team page).
3. SendGrid API key and verified sender (and approval to send real email).
4. AI Sense WhatsApp API documentation and credentials.
5. S3 bucket and credentials (or approval to use local storage on a single server).
6. Confirmation of provisional 45 m² / 54 m² shell packages and TV specification.
7. Official pass/certificate formats if the proposed A4 templates should change.

## 4. Log
- 2026-11-26: Audit complete; dependencies pinned; domain library + unit tests; models/services + integration tests (43 → 44);
  web layer (both portals, 40 routes); route handlers; scripts; E2E. Fixed: lost-click-after-validation bug, false unsubmitted-changes
  warning, whole-project build tracing. All checks green (see docs/TEST_RESULTS.md).
- 2026-11-26 (Phase 2 / v1.0): Live Demonstration removed with safe migration; provisional 2027 schedule and super admin schedule management; terminology, Title Case and content cleanup; page splits; document numbers; inline PDFs. Lint/typecheck clean, 34 unit + 50 integration tests, 22 E2E (+1 intentional skip), production build and clean install from ZIP verified. Package: release/Futurex_Exhibitor_Connect_Production_v1.0.zip.
