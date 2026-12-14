> **Update for OMI 2027:** Read `FUTUREX-WARPBAY-INTEGRATION.md` first. It supersedes the activation, visitor registration, page URLs, and offline scanner instructions below. Keep this earlier guide for Meta configuration details only.

# Futurex Event Connect — engagement extension (pilot)

This patch is based on the supplied December 2026 Futurex source archive. It adds an isolated engagement module without replacing existing exhibitor forms, report endpoints, invitation artwork, approvals, pass PDFs, authentication or email adapters. Existing sidebar entries are retained. The new module is OFF unless explicitly enabled.

## 1. Install in your existing project

Make a Git commit/backup of your current working project. Extract the patch and merge its root folders into the current project (do not create a nested `src` folder). The patch includes `src`, `public/event-tools`, `scripts`, `tests`, `integrations`, `next.config.ts` and this guide. `package.json` and its lockfile are unchanged; use your existing installed dependencies. The complete-source archive is a copy of the supplied source subset, not a standalone replacement for omitted local config, Git metadata or environment files.

Do not change existing MongoDB, R2, SMTP, auth or report settings. For a first test use a separate staging/test MongoDB database with the usual event/bootstrap and test exhibitor accounts; never use real exhibitors to test destructive actions.

Run these commands in the project root:

```bash
npm run lint -- --max-warnings=0
npm run typecheck
npx vitest run tests/unit/engagement.test.ts tests/integration/engagement.test.ts
npm run check
npm run cf:build
```

No full dependency-aware test run or production build has been completed in the authoring sandbox. The above commands are acceptance gates, not a claim that they passed.

Before enabling on any target database, create the new unique and TTL indexes. This command creates indexes only for new engagement collections; it does not delete or migrate existing records:

```bash
npx tsx scripts/engagement-indexes.ts
```

Verify `MONGODB_URI` targets the intended database before running. Do not skip this step: idempotent scans, unique registrations, and meeting booking constraints rely on these indexes. Back up the production database first.

Add the following in the **staging** environment, not in Git:

```dotenv
EVENT_ENGAGEMENT_ENABLED=true
VISITOR_AUTO_APPROVE=false
VISITOR_EMAIL_ACCESS=false
VISITOR_ALLOW_TEST_SCANS=true
```

`VISITOR_ALLOW_TEST_SCANS=true` permits scans before the actual exhibition for staging only. Remove it or set false in production. Default registration status is pending; an authorized organizer approves or revokes a visitor. `VISITOR_AUTO_APPROVE=true` can issue a badge at registration, but the web registration collects self-declared identity and does not implement email OTP verification. Do not enable automatic approval until the organizer accepts that risk. `VISITOR_EMAIL_ACCESS=true` queues the private access code through the existing email outbox; confirm SMTP and scheduler on staging first. Access codes are shown and downloadable during registration regardless of this setting. Never share access codes; they are separate from badge tokens. Lost-code recovery currently requires organizer support; no automated reset.

Restart `npm run dev`. URLs:

- `/event-tools/visitor.html` — public registration, private access-code login, QR PNG, searchable directory, recommendations, visit requests and status polling.
- `/admin/visitor-engagement` — visitor registration approvals, entrance QR scanner, visit counts, daily totals, exhibitor summary, consolidated or exhibitor-specific Excel export.
- `/portal/visitor-leads` — own stall visits, ratings, notes, meeting requests, accept/decline, own Excel export.
- `/event-tools/scanner.html` — offline-capable authenticated scanner; admin = entrance, exhibitor = own booth.
- `/api/engagement/export` — authenticated Excel export (only admin may specify `?companyId=...`).

Existing accounts still sign in the usual way. Public directory displays only active companies that have opted in to publish their catalogue, and only confirmed stall allocations. Visitors must explicitly consent to registration and scan history; sharing phone/email with exhibitors is optional. This is an initial technical consent UI, not a substitute for the organizer's approved privacy notice, retention and data-rights procedures.

## 2. Offline operating procedure

The static scanner shell and its styles/scripts are cached by a narrowly scoped service worker at `/event-tools/`. It never caches API responses, authenticated portal pages, private PDFs, visitor profiles or credentials. A prepared scanner can reopen offline, capture a badge with a supported camera/browser or manual printed code, and save visit rating and notes in IndexedDB. A saved entry is marked pending until the server acknowledges it. The queue is tied to the original event/user/company and requires the original authenticated account to upload it. Queue capacity: 500 scans per browser; prepared account validity: 7 days. Scans can be synchronized up to 14 days after capture, and production scans must have device timestamps within event dates. Browser storage can be cleared/evicted; do not use private browsing or shared/untrusted devices. Do not put confidential information into offline notes. Use Forget device account after use and verify there are no pending entries.

Use HTTPS (or localhost) for service workers/camera permissions. On Chrome/Android and other browsers exposing native `BarcodeDetector`, camera scanning is supported if the browser supports `qr_code`. On browsers without that API (notably many iOS/Safari versions), manual badge-code entry is the built-in fallback. No cross-browser QR decoder library is bundled. Test each phone before the event. Visitors should save their approved QR image and badge code/screenshot before travel; the manual code is displayed next to the QR. WhatsApp QR replies include the printed code in the caption.

Test airplane mode:
1. Online, sign in as a test exhibitor, open the scanner, press Connect / verify account. Wait for the offline-shell installation message. Reopen the same scanner URL online to ensure it is controlled by the service worker.
2. Approve a test visitor and save its badge. Turn airplane mode on, reload the scanner, enter or scan the code, add rating/notes and save. The pending count must increase, with no claim of server verification.
3. Close/reopen the scanner offline and confirm the pending count remains. Turn internet back on, press Sync pending scans, wait for server confirmation. Verify the visit in the exhibitor and admin dashboards. Sync the same request again in a test to verify no double count.
4. Switch to another account and check that the original queue cannot be uploaded by that account. Reauthenticate as the original account and finish syncing. Test revoked/invalid QR rejection and manual discard of rejected records.

Only the prepared scanner shell, local scan queue and a previously downloaded visitor QR work fully offline. Registration, new visitor identity lookup, authoritative approval, public directory refresh, admin pages, cross-device synchronization, AI and WhatsApp require the server/internet. Full venue-wide offline operation with all accounts would require a separately provisioned local LAN server/database and a carefully designed cloud reconciliation process; this is not part of this patch. A service worker cannot provide a live remote database without internet. Do not claim this is a fully offline website.

Deduplication: same request UUID is idempotent, same visitor/stall/kind within one 15-second device-time bucket is treated as duplicate across devices, and consecutive same-badge captures on the same device within 20 seconds are blocked. This is an approximate accidental-scan guard (bucket boundaries/incorrect device clocks can differ), not physical tracking. Separate genuine visits on separate days count independently. Offline timestamps are identified as device-observed; server receipt timestamp is exported separately. Unique booth visitors are distinct people; repeat booth visits are total booth interactions minus unique visitor–booth relationships. Entrance scans are counted separately. Excel includes unique leads (latest scan rating and notes), full visit history, day totals, exhibitor totals and meetings. Exports are bounded at 20,000 rows per sheet; for larger events use per-exhibitor exports or implement paginated/streamed exports before deployment. UI lists most recent 500 registrations/scans and 200 meetings.

## 3. Optional AI semantic recommendations

Without an API key, standard keyword matching uses published company names, submitted product descriptions/displayed products and target-buyer keywords. This is not AI. To enable the optional semantic ranking, configure a dedicated, budget-limited OpenAI API key in the server environment:

```dotenv
ENGAGEMENT_OPENAI_API_KEY=YOUR_SERVER_SIDE_KEY
```

Do not commit the key or put it in `NEXT_PUBLIC_*`. The approved visitor explicitly opts in before requesting AI matching. The server sends business-interest text and published exhibitor product descriptions/names (with obvious email and phone patterns removed); do not include confidential or personal information in that text. It uses `text-embedding-3-small`, caches company vectors by content hash, scores cosine similarity and ranks up to 100 candidates. It does not send account details, lead notes, badges or raw visitor contact fields. Similarity is not purchase probability. Failure leaves the standard directory available. API rate and candidate caps are present; set provider-side billing limits. The AI integration has not been exercised against a live API in this environment. See https://platform.openai.com/docs/api-reference/embeddings/create.

## 4. Optional WhatsApp Cloud API and in-app Flow

This is a separate, disabled-by-default integration. It does not change the existing WhatsApp/email adapters or use WhatsApp Web automation. Configure a Meta Business account, Cloud API number, developer app, appropriate access token and permissions. In WhatsApp Manager create a static Flow using `integrations/whatsapp/visitor-registration-flow.json`. Validate in the official Flow editor and publish it; confirm the screen ID is `REGISTER`. Set these server-only environment variables in staging:

```dotenv
ENGAGEMENT_WHATSAPP_ENABLED=true
ENGAGEMENT_META_APP_SECRET=YOUR_META_APP_SECRET
ENGAGEMENT_META_ACCESS_TOKEN=YOUR_META_ACCESS_TOKEN
ENGAGEMENT_META_PHONE_ID=YOUR_PHONE_NUMBER_ID
ENGAGEMENT_META_FLOW_ID=YOUR_PUBLISHED_FLOW_ID
ENGAGEMENT_META_GRAPH_VERSION=YOUR_SUPPORTED_GRAPH_VERSION
ENGAGEMENT_META_VERIFY_TOKEN=YOUR_RANDOM_VERIFY_TOKEN
```

Use the real supported Graph version string such as the one specified in your Meta dashboard, including leading `v`. Existing `APP_URL` must be the intended public HTTPS origin. Configure webhook callback `https://YOUR_PORTAL_HOST/api/engagement/whatsapp`, verify using the matching token and subscribe to the `messages` field. The GET verification and POST raw-body HMAC signature checks are implemented. Only messages for the configured phone-number ID are processed. Do not expose the access token, app secret or verify token in the browser or source control.

Send `REGISTER` or `HI` from a test WhatsApp account. Submit the in-WhatsApp static registration form. The signed, sender/event-bound flow token and inbound receipt lease guard webhook replays. The same registration service saves the visitor in MongoDB. The bot replies with a private access code and portal link; if automatic approval is enabled, it also uploads/sends the QR image. Otherwise the visitor sends `QR` after approval to retrieve it. `EXHIBITORS` returns a short published directory and a link to plan meetings. These are command-based responses, not a free-form AI concierge. The implementation responds only to fresh inbound requests within the service window; proactive approved template campaigns and delivery-status reporting are not implemented. Graph requests are synchronous with bounded timeouts and a failed webhook returns 503 so Meta can retry. A provider timeout can still cause duplicate outbound replies; registrations and completed receipt processing are idempotent, not exactly-once message delivery. Production webhook queues and delivery-status monitoring should be hardened after live validation. No Meta credentials or actual Flow publishing/validation were available during authoring, so this code is an integration candidate, not a verified live connection. See https://developers.facebook.com/documentation/business-messaging/whatsapp/flows/ and https://developers.facebook.com/documentation/business-messaging/whatsapp/overview/.

## 5. Acceptance gates and deployment

Check full existing regression tests and the new integration tests. Test real mobile camera on each model, offline reload and reconnect, approval/revoke, wrong-event/wrong-account QR, three different-day scans for one visitor (1 unique / 3 total / 2 repeats), two exhibitors, contact-sharing on/off, meeting conflict, export, admin deletion, old reports/downloads, official document attachment delivery and all existing exhibitor forms. Check any new error output before deploying. The existing app's visible-page 20-second refresh and BroadcastChannel updates are reused; this is not WebSocket-based instant multi-device chat. Meeting requests carry a message and can be accepted/declined; free-form two-way inbox, floor-plan navigation, visitor OTP, full offline backend, and venue-wide load testing are not included.

After staging passes, set the same enabled flags on Vercel/Cloudflare (both if used, same event database and same index set). Disable test scans in production. Only one public WhatsApp webhook host should be configured. Rebuild/deploy through your established workflow; no existing environment secrets are included here. Feature can be hidden by setting `EVENT_ENGAGEMENT_ENABLED=false` and redeploy/restart. Disable WhatsApp flag separately. New collections are additive and retained when disabled. Existing Delete All Data removes new company-scoped scan/meeting/matching records alongside old data; visitor registrations are event-level and not removed by deleting one exhibitor.

Suggested Git commands after acceptance:

```bash
git diff --check
git status
git add src public/event-tools scripts/engagement-indexes.ts tests/unit/engagement.test.ts tests/integration/engagement.test.ts integrations/whatsapp next.config.ts FUTUREX-EVENT-CONNECT-SETUP.md
git commit -m "feat: add visitor engagement, offline QR capture and optional AI/WhatsApp"
git push origin main
```

When updating the static scanner shell in future, bump `CACHE` version in `public/event-tools/sw.js` to activate the new shell; the IndexedDB queue is kept. Validate queued scans before changing the DB schema.
