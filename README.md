# Futurex Exhibitor Connect

Private operations portal for **confirmed exhibitors** of the **5th Odisha Mining & Infrastructure International Expo 2027**
(7–10 January 2027, Baramunda Ground, Bhubaneswar) – organiser: Futurex Trade Fair & Events Pvt Ltd.

Two portals in one Next.js app:

| Exhibitor portal (`/portal`) | Organiser console (`/admin`) |
|---|---|
| Company profile & stall (enter once, reused everywhere) | Overview: completion by form, pending/overdue/approvals |
| Directory & marketing (50-word limits, logo/brochure/video/photos, consent) | Exhibitor list: search, filters, pagination, duplicate-stall flags |
| Fascia name (shell only, ≤30 non-space chars) | Add exhibitors: single, pasted list or XLSX with validation preview |
| Furniture & fittings (catalogue, 18 % GST, Not required) | Exhibitor detail: corrections, account actions, confirmations, unlocks |
| Power (single + three phase, buildup + exhibition period, charged once) | Approvals: stall designs, stall possession, passes (bound to revision) |
| Stand design & fabricator (bare only, PDF < 5 MB, 10 ft indoor, declaration) | Passes: approve / request changes / reject / revoke, printable PDF |
| Machinery & Equipment (3 m indoor technical review flag) | QR verification page (organizer login required) |
| Exhibitor badges (ceil(area×2/9), admin override) | Reports: 15 reports × XLSX/PDF × individual/selected/all, media ZIP |
| Possession authorisation (digital, replaces letterhead) | Communications: announcements, reminders, delivery log, retry |
| Material entry / temporary removal / exit passes with QR | Settings (super admin): rates, GST, deadlines, shell bands, terms, contacts, services, schedule, FAQ, catalogue |
| Documents: possession authorisation & bonafide certificate PDFs | Admin team (super admin), audit log |
| Notifications, support, venue, schedule, FAQ, rules | |

Not in scope (by design): CRM, stall booking, floor plan, online payment, vendor/security logins, participation history.

See [DECISIONS.md](DECISIONS.md) for every assumption and deviation, [PROGRESS.md](PROGRESS.md) for the audit and checklist,
[docs/TEST_RESULTS.md](docs/TEST_RESULTS.md) for actual test runs, [DEPLOYMENT.md](DEPLOYMENT.md) and [docs/BACKUP.md](docs/BACKUP.md).

## Stack

Next.js 16 (App Router, Turbopack) · React 19 · TypeScript (strict) · Tailwind CSS 4 with in-repo shadcn-style components · MongoDB with
Mongoose 8 · Auth.js v5 (credentials, Argon2id) · Zod 4 · React Hook Form · ExcelJS · PDFKit · QRCode · JSZip · S3-compatible storage
(AWS SDK v3) · SendGrid SDK · Vitest · Playwright. Exact versions are pinned in `package.json` / `package-lock.json`.

## Quick start (local development, Windows PowerShell)

Requirements: Node.js 22.12+ (tested on 24.20). No MongoDB installation is needed for development.

```powershell
npm ci
```

```powershell
Copy-Item .env.example .env
```

Edit `.env` and set `AUTH_SECRET` (generate one with the command below). Leave `EMAIL_PROVIDER=local` so no real email is sent.

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Start a local MongoDB in a separate terminal (data kept in `.data/mongo`; first run downloads the MongoDB binary once):

```powershell
npm run db:dev
```

Create the event, its 2027 configuration and the first super admin (prints a single-use activation link – there is no default password):

```powershell
npm run bootstrap -- --email you@yourcompany.com --name "Your Name"
```

Optionally load **synthetic** demo exhibitors (development only; refuses production and non-local databases):

```powershell
npm run seed:demo
```

Run the app:

```powershell
npm run dev
```

Open http://localhost:3000. With `EMAIL_PROVIDER=local`, emails (invitations, resets, notifications) are recorded in the outbox as
**simulated** and copied as JSON into `.data/mail/` – open the latest file to find an invitation link during development.

## Scripts

| Command | Purpose |
|---|---|
| `npm run dev` / `build` / `start` | Next.js development / production build / production server |
| `npm run lint` · `npm run typecheck` | ESLint (flat config) · `tsc --noEmit` |
| `npm test` | Unit + integration tests (Vitest; integration uses an in-memory MongoDB) |
| `npm run test:e2e` | Playwright E2E against an isolated server (in-memory DB + synthetic seed). Requires `npm run build` first. Uses installed Microsoft Edge (`PW_CHANNEL=chromium` to use Playwright's Chromium after `npx playwright install chromium`). |
| `npm run check` | lint + typecheck + tests + build |
| `npm run db:dev` | Local development MongoDB on 127.0.0.1:27017 |
| `npm run bootstrap -- --email … --name …` | Create event/config/catalogue and a super admin (activation link, or `--password-stdin`) |
| `npm run seed:demo` | Synthetic demo data (dev only) |
| `npm run outbox:worker` | Deliver queued email/WhatsApp (`--once` for cron) |
| `npm run migrate` | Apply pending data migrations (also automatic at server start) |
| `npm run db:backup` / `db:restore` | Logical database export / restore |

## Configuration and integrations

All configuration is via environment variables – see [.env.example](.env.example).

| Integration | Status |
|---|---|
| MongoDB | Required. Standalone or replica set; no multi-document transactions are used. |
| File storage | `local` (outside `public/`, served only through authorised routes) or `s3` (private bucket, SSE, 5-minute presigned downloads). The S3 adapter is implemented with the official AWS SDK but **has not been tested against a real bucket** (no credentials supplied). |
| Email | `local` = simulated (default). `sendgrid` uses the official `@sendgrid/mail` SDK; **not tested with real credentials**, and must only be enabled with the owner's approval and a verified sender. |
| WhatsApp (AI Sense) | **Pending API documentation.** No endpoint is implemented; with `WHATSAPP_PROVIDER=aisense` messages are recorded as *skipped* with that reason. `local` = simulated. |
| Virus scanning | No scanner available. Uploads are type-sniffed, size-limited, PDF scripts/launch actions rejected, stored privately with random keys and marked `not_scanned`. |

## Security summary

- Invitation-only accounts; 72-hour single-use hashed invite tokens; resend/revoke; temporary password with forced change; 60-minute reset links.
- Argon2id password hashing; login rate limits and 15-minute lockout after 10 failures; generic responses for unknown emails.
- JWT sessions re-validated against the database on every request (deactivation, password change and "sign out everywhere" revoke sessions immediately).
- Server-side checks on every mutation/download: role, company ownership (no IDOR – foreign ids return 404), event scope, deadline lock, applicability, revision/version (optimistic concurrency).
- Server Actions (built-in origin check) and explicit Origin checks on POST route handlers; SameSite cookies; strict security headers and CSP.
- Spreadsheet formula-injection escaping; sanitised filenames; https-only external links that are never fetched server-side.
- Audit trail for account, approval, configuration, export and destructive actions; secrets are redacted from audit details and logs.
- Private reference documents (with sample exhibitor data and old bank details) are git-ignored, docker-ignored and verified absent from build traces; a unit test fails if bank-detail patterns appear in shipped code.

## Project layout

```
src/app/(auth)        sign-in, forgot/reset password, invitation
src/app/portal        exhibitor portal          src/app/admin   organiser console
src/app/api           uploads, downloads, PDFs, reports, ZIP export, health
src/app/actions       Server Actions (thin wrappers over services)
src/components        UI kit, app shell, module forms, admin widgets
src/lib               pure domain logic: money/GST, calculations, schemas, sanitisation, dates
src/server            models, services, security, messaging (outbox + adapters), storage, PDFs, reports
scripts               dev DB, bootstrap, demo seed, outbox worker, E2E server
tests                 unit, integration (in-memory MongoDB), e2e (Playwright)
public/brand          official logos (byte-identical copies)   public/furniture  original illustrative SVGs
```
