# Futurex Exhibitor Connect – Deployment Guide

Nothing in this package is deployed or connected to live services. Real email, WhatsApp, DNS and paid resources require the owner's approval.

## 1. Server requirements
- Node.js **22.12+** (tested on 24.20), npm 10+.
- 1 vCPU / 2 GB RAM minimum (uploads up to 100 MB are buffered per request).
- MongoDB **6.0+** – MongoDB Atlas (M10+ recommended) or a self-managed replica set. No multi-document transactions are used.
- A private S3-compatible bucket (AWS S3, Cloudflare R2, MinIO, DigitalOcean Spaces) for production file storage.
- Reverse proxy / load balancer with HTTPS (nginx, Caddy, cloud LB).

## 2. Installation
```bash
npm ci
cp .env.example .env        # then fill in real values (never commit .env)
npm run build
```

## 3. Environment variables (see `.env.example`)
| Variable | Production value |
|---|---|
| `NODE_ENV` | `production` (set by `npm start`) |
| `APP_URL`, `AUTH_URL` | Public https origin, e.g. `https://exhibitors.example.com` (no trailing slash) |
| `AUTH_SECRET` | 48+ random characters: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `PASS_QR_SECRET` | Optional separate secret for pass QR signatures (rotating it invalidates printed passes) |
| `MONGODB_URI` | Atlas SRV string with a dedicated database user (readWrite on one database) |
| `STORAGE_PROVIDER` | `s3` |
| `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` | Bucket-scoped credentials (Get/Put/DeleteObject only) |
| `S3_ENDPOINT`, `S3_FORCE_PATH_STYLE` | Only for non-AWS providers |
| `EMAIL_PROVIDER` | `local` until approved, then `sendgrid` |
| `SENDGRID_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO` | SendGrid key (Mail Send only) and a verified sender |
| `WHATSAPP_PROVIDER` | `disabled` (AI Sense integration pending API documentation) |
| `OUTBOX_INLINE` | `true` |
| `SKIP_MIGRATIONS` | leave unset (migrations run automatically at start) |

The app refuses to start in production without a strong `AUTH_SECRET`, or with incomplete S3/SendGrid settings when those providers are selected. Session cookies are `HttpOnly`, `SameSite=Lax` and `Secure` over HTTPS; HSTS is sent in production.

## 4. MongoDB (Atlas)
1. Create a cluster (region near India, e.g. Mumbai) with Cloud Backup enabled.
2. Create a database user restricted to the application database; allow the app server's IP in Network Access.
3. Use the SRV connection string as `MONGODB_URI`, e.g. `mongodb+srv://USER:PASSWORD@cluster.xxxxx.mongodb.net/futurex_exhibitor_connect?retryWrites=true&w=majority`.
Indexes are created automatically on first start.

## 5. Storage
Create a private bucket: Block Public Access on, default encryption on, versioning on. Files are served only through authorised routes; S3 downloads use 5-minute presigned URLs. For a single-server pilot, `STORAGE_PROVIDER=local` with `STORAGE_LOCAL_DIR` on a persistent, backed-up disk is supported.

## 6. Email and WhatsApp
- **Email:** keep `EMAIL_PROVIDER=local` (messages are recorded as *simulated*, nothing is sent) until the owner approves live sending. Then verify the sender domain in SendGrid (SPF/DKIM), set `EMAIL_PROVIDER=sendgrid`, and send one test to an internal address.
- **WhatsApp (AI Sense):** not implemented – API documentation and credentials are pending. Use `WHATSAPP_PROVIDER=disabled`; messages are recorded as *skipped*. Implement `AiSenseWhatsAppAdapter.send` in `src/server/messaging/adapters.ts` once documentation is supplied.
- **Outbox worker:** run `npm run outbox:worker` as a second long-running process (or `npm run outbox:worker -- --once` from cron every minute).

## 7. Domain and HTTPS
Point DNS (A/CNAME) to the server or load balancer, terminate TLS (Let's Encrypt or managed certificate), and proxy to `http://127.0.0.1:3000`. Forward `Host`, `X-Forwarded-For`, `X-Forwarded-Proto`, `X-Forwarded-Host`. Allow request bodies up to **110 MB** on `/api/uploads` (nginx: `client_max_body_size 110m;`).

## 8. Build and start
```bash
npm run build
npm start                    # serves on port 3000 (PORT env to change)
npm run outbox:worker        # separate process
```
Health check: `GET /api/health` → `{"status":"ok"}`. Use a process manager (systemd, PM2, container restart policy).

## 9. Database initialisation and migrations
```bash
npm run bootstrap -- --email ops-lead@yourcompany.com --name "Ops Lead" --no-drafts
```
Creates the 2027 event, configuration (provisional schedule, deadlines, rates, GST, terms, furniture catalogue) and applies migrations. Pending migrations also run automatically when the server starts; `npm run migrate` applies them manually. Migrations are idempotent and never overwrite administrator changes. Omit `--no-drafts` to load contacts from the 2025 manual as **unpublished** drafts.

## 10. Super Admin account
The bootstrap command above prints a single-use activation link (valid 72 hours) – there is no default password. Alternatively pipe a password via stdin (never on the command line):
```bash
echo "<strong password>" | npm run bootstrap -- --email ops-lead@yourcompany.com --name "Ops Lead" --password-stdin
```
The super admin then invites up to three limited admins (Admin Team) and exhibitors (Exhibitors → Add Exhibitors). **Never run `npm run seed:demo` in production** (it refuses to).

## 11. Backup and restore
- **Atlas:** enable Cloud Backup (daily snapshots, 35-day retention, point-in-time restore).
- **Self-managed:** daily `mongodump --uri "$MONGODB_URI" --gzip --archive=fec-YYYYMMDD.gz`; restore with `mongorestore --uri "$MONGODB_URI" --gzip --archive=… --drop`.
- **Files:** bucket versioning + lifecycle (35 days), optional cross-region replication.
- **Logical export (any environment):** `npm run db:backup -- --out <folder>` and `npm run db:restore -- --from <folder> --yes`.
- Stop the app and worker before restoring; rehearse a restore before go-live.

## 12. Go-live checklist
- [ ] HTTPS working; `APP_URL`/`AUTH_URL` match the domain.
- [ ] Strong `AUTH_SECRET`; least-privilege database and bucket credentials.
- [ ] Super admin activated; limited admins invited.
- [ ] 2027 schedule and deadlines reviewed and set to **Confirmed** (Settings → Exhibition).
- [ ] Contacts and service partners verified and published.
- [ ] Backups enabled and restore rehearsed.
- [ ] SendGrid approved and tested (or email left as `local`).

## 13. Pending external inputs
| Item | Needed from owner |
|---|---|
| MongoDB Atlas cluster and connection string | Account and cluster |
| S3-compatible bucket and credentials | Provider account |
| SendGrid API key and verified sender domain | Account + approval to send |
| AI Sense WhatsApp API documentation and credentials | Provider documentation |
| Domain and TLS certificate | DNS access |
| Super admin and limited admin email addresses | Names and emails |
| Confirmed 2027 operational schedule | Organizer confirmation (currently provisional) |
| Confirmation of 45 m² / 54 m² shell packages and TV specification | Organizer confirmation |
