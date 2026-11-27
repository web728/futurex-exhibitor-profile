# Decisions, assumptions and deviations

Source precedence: explicit 2027 decisions in `REQUIREMENTS.md` / `CONFIG.json` > 2027 brand sheet visuals > historical 2024/2025 forms and manual. Each entry says where it came from.

## Scope & platform
| # | Decision | Reason / source |
|---|---|---|
| D1 | Greenfield Next.js 16 App Router app at the repository root. Reference PDFs/DOCX stay where they are, are **not** under `public/`, and are excluded by `.gitignore`/`.dockerignore`. | Repo had no code; reference files contain sample exhibitor data and old bank details. |
| D2 | Pinned: next 16.4.6, react 19.3.1, next-auth 5.0.0-beta.32 (Auth.js v5 is only published as beta), mongoose 8.24.11 (stable 8.x line rather than new 9.x major), zod 4, TypeScript 5.9.3 (TS 7 native compiler not yet supported by Next tooling), ESLint 9 (eslint-config-next plugins not yet ESLint 10 compatible). | Compatibility. |
| D3 | No multi-document transactions. All critical writes are single-document atomic operations (`findOneAndUpdate` with version filters, `$inc` counters, unique indexes). | Works on standalone MongoDB and Atlas alike; local dev uses a standalone `mongodb-memory-server`. |
| D4 | One event UI in V1. Every collection carries `eventId`; the "current" event is the one flagged `isCurrent`. | Multi-event data, single-event UI requirement. |
| D5 | shadcn/ui-style components are written in-repo (Radix Slot/Dialog + CVA + tailwind-merge) instead of running the shadcn CLI. | Same result without a network code generator; components are editable source. |

## Accounts & security
| # | Decision | Reason |
|---|---|---|
| D10 | Auth.js credentials provider with JWT sessions (8 h). Each request re-validates the user against MongoDB (`status === active` and `sessionVersion` matches the token). Deactivation, password change and admin "revoke sessions" increment `sessionVersion`, which invalidates every existing session. | Credentials provider cannot use DB sessions; this provides immediate revocation. |
| D11 | Passwords hashed with Argon2id (`@node-rs/argon2`, m=19 MiB, t=2, p=1 – OWASP minimum). | Requirement. |
| D12 | Invite tokens: 32 random bytes, only SHA-256 hash stored, single use, 72 h expiry, resend revokes earlier tokens. Reset tokens: same, 60 min expiry. | Requirement (72 h for invites); reset expiry not specified → 60 min. |
| D13 | Optional temporary password: generated server-side, shown **once** to the admin, user forced to change at first login. | Requirement. |
| D14 | **Configuration is super-admin only** (deadlines, rates, GST, catalogue, shell bands, terms, contacts, schedule, FAQ, branding, admin roles). Limited admins see settings read-only. | Requirements say "Super admin only … manages global configuration" and acceptance test "limited admin cannot delete/configure". The furniture section's "Admin can configure rates" is read as the super admin. |
| D15 | Limited admins capped at 3 (`maxLimitedAdmins` in config, editable by super admin). | "Super admin + 3 limited admins". |
| D16 | One exhibitor login per company per event (`Membership` unique on event+company and event+user). | "One shared account per company". |
| D17 | Rate limits (Mongo TTL collection): login 10/15 min per email+IP, password reset 5/h per email, uploads 60/h per user. Account lock 15 min after 10 consecutive failures. | Brute-force protection. |
| D18 | Server Actions rely on Next.js built-in Origin check for CSRF; custom POST route handlers (uploads) verify `Origin`/`Host` explicitly; auth cookies are `SameSite=Lax`, `HttpOnly`, `Secure` in production. | CSRF requirement. |

## Profile, stall & applicability
| # | Decision | Reason |
|---|---|---|
| D20 | Exhibitor enters stall number / hall / area / scheme once (only while the stall is unconfirmed). After admin confirmation only admins edit. | "entered once by exhibitor, admin corrects". |
| D21 | Duplicate stall numbers within the same event + hall are **flagged**, not blocked (shown on admin list and detail). | "Flag duplicate stall numbers". |
| D22 | Stall changes add an `affected_by_stall_change` flag to already-submitted modules that depend on the stall (fascia, design, badges, possession, power, furniture). History is never deleted; admins acknowledge flags. Applicability (fascia shell-only, design bare-only) is derived, never stored. | Requirement. |
| D23 | Shell facility bands come from config (CONFIG.json seed). 45 m² and 54 m² bands are shown as "provisional". Areas matching no band show "Allocation pending" until an admin sets a per-stall allocation. | CONFIG.json + requirement. |

## Forms
| # | Decision | Reason |
|---|---|---|
| D30 | Every module keeps an autosaved `draft` and a separate last-`submitted` copy. Reports use the submitted copy. Editing after submission does not withdraw the submission; re-submitting creates a new revision and alerts all admins. | "editable until deadline", "revision alerts all admins", reports must stay stable. |
| D31 | Stored states: not_started, draft, submitted, not_required, changes_requested, approved, rejected. `locked`, `overdue`, `not_applicable` are derived at read time. | Requirement. |
| D32 | A deadline that is not configured means "no published deadline" and no lock. After a configured deadline the server rejects exhibitor writes unless an unexpired, unrevoked `FormUnlock` exists for that company + module. Admin writes are never deadline-locked. | Requirement. |
| D33 | Rate snapshot = rates in force when that revision was saved (exhibitor submit or admin edit). Later rate changes do not alter earlier revisions. | "Preserve submitted rate snapshots". |
| D34 | Catalogue required items: representation type, products/services description, products displayed, logo. Optional: brochure, video (file or HTTPS link), up to 10 product photos, target buyers. | "optional fields/assets do not reduce required completion"; logo is the minimum for a directory entry. |
| D35 | "Nepal Office" (historical) becomes "Indian office / branch of an overseas company". Options: Principal / manufacturer, Agent / distributor (represents another company), Indian office of an overseas company. Represented company details required for the last two. | Requirement ("adapt to India"). |
| D36 | Fascia: input is upper-cased automatically, whitespace collapsed, allowed characters A-Z 0-9 space & . , - ' ( ) / +. Limit counts non-whitespace characters (30 ok, 31 rejected). | Requirement + manual (cut-out lettering, no logo). |
| D37 | Furniture item 9 is named "TV" only; specification/accessory marked "to be confirmed by organizer". | Old label "TV with" is incomplete; requirement says do not invent. |
| D38 | Furniture images are original geometric SVG illustrations created for this project, labelled "Illustrative image" and replaceable by the super admin. | No licensed product photos supplied; must not imply supplier stock. |
| D39 | Power: kW validated to max 2 decimals, stored as integer hundredths of a kW; amount per phase = (buildup + show) × rate, rounded half-up to paise; GST 18 % half-up. No day multiplier. Example: 1 + 7 kW single = ₹24,000 + ₹4,320 = ₹28,320. | Owner override of "per day" label. |
| D40 | Design PDF must be **strictly under** 5 MB (5 × 1024 × 1024 bytes). Indoor bare height ≤ 10 ft enforced; outdoor height free text value, flagged "subject to approval". | Requirement. |
| D41 | Bare design declaration is a checkbox bound to the current terms version; the server records terms version, user/account, company and UTC time. No signature/stamp upload. | Requirement. |
| D42 | Machinery: indoor items whose height exceeds 3 m (any unit converted) get a "technical review" flag. *(Phase 2: Live Demonstration and its approval removed – see D90.)* | Manual + requirement. |
| D43 | Badges: default cap ceil(area × 2 / 9) computed with integer maths on area in hundredths of m²; admin override per stall. At least one person required to submit. No badge download for exhibitors. | Requirement (9→2, 12→3, 18→4). |
| D44 | ₹25,000 refundable deposit per stall is displayed as information on the design and possession pages only. No GST, no tracking, no proof upload. | Requirement. |

## Passes, possession, certificates
| # | Decision | Reason |
|---|---|---|
| D50 | Pass numbers: `<prefix>-ME-0001` (material entry), `-TR-` (temporary removal), `-EX-` (exit). Counters are per event and per type, incremented atomically. Prefix defaults to `OMIE27` and is configurable. | Unique pass numbers. |
| D51 | One material entry pass and one exit pass per company per event (partial unique index); any number of temporary removal passes. | Requirement. |
| D52 | Re-submitting an approved pass keeps the number, increments the version and immediately invalidates the previous approval and QR token. | "Revisions same number, new version, invalidate old approval". |
| D53 | QR encodes `<APP_URL>/admin/verify?n=<number>&v=<version>&t=<token>`. Only a hash of the token is stored. The page requires an admin login and shows VALID only for an approved, unrevoked pass whose current approved version and token match. No public endpoint exposes pass data. | Requirement (no security login, authenticated admin verification). |
| D54 | Exit pass: visible but locked until an admin records organizer dues cleared + contractor dues cleared (or not applicable) and releases exit. Prefilled from the latest submitted entry pass; reconciliation warnings (missing items, quantity differences, items not on entry pass) shown to exhibitor and admin; admin approval required before issue. | Requirement + manual §9c. |
| D55 | Possession authorisation (replaces the letterhead letter) requires: submitted representative details, admin-confirmed full payment, approved design for bare stalls. Deposit is checked offline by staff (not tracked). | Requirement + manual §14. |
| D56 | Bonafide Exhibitor certificate PDF becomes downloadable only after an admin releases it, which requires full payment confirmation. | Manual §5 + requirement. |
| D57 | All generated documents are A4 "proposed templates" with both logos, a system-generated statement and the approving admin's name/time. No signature or stamp images. | No official pass format supplied; "No fake signatures". |

## Communications
| # | Decision | Reason |
|---|---|---|
| D60 | Durable outbox collection with unique idempotency key; statuses pending → processing → sent / simulated / failed / skipped. `simulated` is used by local adapters and is never shown as "sent". | "no false sent status". |
| D61 | Email: SendGrid adapter via the official `@sendgrid/mail` SDK, enabled only when `EMAIL_PROVIDER=sendgrid` and `SENDGRID_API_KEY` + `EMAIL_FROM` are set. Default adapter is `local`, which records the message in the outbox and writes a copy to `.data/mail/`. | No credentials supplied; no real messages without approval. |
| D62 | WhatsApp: AI Sense documentation is pending, so **no endpoint is implemented**. With `WHATSAPP_PROVIDER=aisense` messages are marked `skipped` with reason "AI Sense adapter pending API documentation". `local` records them as `simulated`. | "never invent API endpoints". |
| D63 | Marketing announcements skip companies that opted out; transactional messages (invites, resets, approvals, deadlines) ignore the opt-out. | Requirement. |
| D64 | Historical contacts (2025 manual) are loaded by `bootstrap` as **unpublished, unverified drafts**; exhibitors only see published entries. No contacts are published by default. | "Old contacts unpublished drafts until verified". |

## Data protection
| # | Decision | Reason |
|---|---|---|
| D70 | Uploads: magic-byte sniffing (PNG/JPEG/PDF/MP4), size limits, sanitized filenames, random storage keys, private storage (local `.data/storage` or S3 bucket). Downloads only through authorised routes; S3 uses 5-minute presigned URLs. Virus scanning: no scanner available → assets marked `scanStatus: not_scanned`, documented. | Requirement. |
| D71 | Excel exports prefix any cell starting with `= + - @` tab or CR with `'`. | Formula injection. |
| D72 | External video links must be `https://` and are only rendered as links (`rel="noopener noreferrer"`), never fetched by the server. | "never server-fetch arbitrary links". |
| D73 | Demo seed is synthetic (`*.example.com`, fictitious companies), refuses to run when `NODE_ENV=production`, and is never part of `bootstrap`. | Requirement. |
| D74 | No bank details anywhere in code, seed or UI. A unit test scans shipped folders for IFSC-style codes and long account numbers. | Requirement. |
| D75 | Uploaded PDFs containing `/JavaScript`, `/JS`, `/Launch` or `/EmbeddedFile` are rejected (substitute for an antivirus scan). A legitimate CAD export with such features would need re-exporting. | Upload content checks without a scanner. |
| D76 | Filesystem paths used at runtime are statically scoped so the production build never traces the project root (where the private reference documents live). Verified by scanning `.nft.json` traces. | Keep private sources out of deploy artefacts. |
| D77 | PDFs embed the Latin subset of Montserrat/Anton; characters outside Latin-1 are transliterated or replaced, and ₹ is printed as "INR". The web UI shows ₹ normally. | Font subset coverage. |
| D78 | Uploads pass through the app server (buffered, max 100 MB video). For heavy video traffic, a later version can switch to presigned direct-to-S3 uploads with post-upload verification. | Simplicity for V1. |

## UI
| # | Decision | Reason |
|---|---|---|
| D80 | White workspace, dark #202222 sidebar with a white logo tile, thin black/yellow hazard stripe accents, straight edges (2–3 px radius), Anton only for page titles. Yellow is used as a fill with dark text (never yellow text on white) for contrast. | 2027 brand sheet + accessibility. |
| D81 | Module forms validate field errors on change, not on blur. Clearing errors on blur shifted the Submit button mid-click and swallowed the click (found by E2E). | Defect fix. |
| D82 | The approval/review card disappears once a pass or form is decided; the page then shows the decided state (badge, Revoke card) instead of a toast. | Avoid stale action forms. |
| D83 | E2E runs against Microsoft Edge already installed on the machine (`channel: msedge`), avoiding a browser download; `PW_CHANNEL=chromium` switches to Playwright's Chromium. | Toolchain available. |
| D84 | The "Exhibition open days" schedule entry is pre-filled with the explicit 2027 dates (7–10 Jan); all other schedule entries and every deadline start unpublished. | Explicit 2027 decision vs conflicting historical dates. |

## Phase 2 (2026-11-26)
| # | Decision | Reason |
|---|---|---|
| D90 | Live Demonstration removed completely (UI, schema, validation, approvals, queue, counters, reports, terms, seed, tests). Only design and possession need approval (`APPROVAL_MODULES`). | Owner scope change. |
| D91 | Legacy compatibility: the machinery schema upgrades old items on read (`arrivalAt` → `arrivalDate`/`arrivalTime`, `unloadingOther` → `handlingDetails`, demo fields dropped). Migration `2026-11-26-phase2-refinement` normalises current submissions, resets demo-driven statuses to *submitted* and clears reviews; revision and approval history is kept. | No validation failures or pending states from legacy data. |
| D92 | Migrations run once per database (ledger `migrations`, id as lock), automatically at server start (`src/instrumentation.ts`) and via `npm run migrate`. Configuration is replaced only when it still equals the Phase 1 defaults (kept verbatim in `legacy-defaults.ts`); unset deadlines are filled. | Safe, idempotent, preserves admin changes. |
| D93 | Provisional 2027 schedule and deadlines derived from 2025 offsets; conflicts resolved as documented in docs/2027_PROVISIONAL_SCHEDULE.md. Single "Provisional" status shown until confirmed. | Owner instruction. |
| D94 | Exhibition dates on the Event; visitor hours and schedule status on the config; super admin edits both (audited). Schedule entries carry a category and are saved in chronological order. | Super admin schedule management. |
| D95 | Display names changed only in labels; database keys (`catalogue`, `possession`, `material_entry`…) unchanged. American spelling throughout UI, PDFs, notifications. | Avoid data migrations for naming. |
| D96 | Marketing publication consent moved to Directory and Marketing; the marketing-message opt-out stays in Company Profile. | Consent next to the assets it governs. |
| D97 | Document numbers (`<prefix>-PA-0001`, `-BC-0001`) assigned once on first issue from atomic counters; Documents page offers View (inline) and Download. | Professional document register. |
| D98 | Inline PDFs: page CSP applies only to non-API routes; PDF responses send `default-src 'none'; object-src 'self'; frame-ancestors 'none'` (browser viewer works); other downloads keep a `sandbox` CSP. All file routes still require authentication and ownership checks. | Chrome blocks PDF rendering under `sandbox`. |
| D99 | E2E accounts use a random per-run password generated in `playwright.config.ts`; no test password is stored in the repository. | No credentials in the deployment package. |