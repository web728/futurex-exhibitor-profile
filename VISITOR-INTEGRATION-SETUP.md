# Futurex / Odisha Mining visitor integration

## What changed
The main registration API continues to save in MongoDB `futurex.visitors`, Google Sheets, send admin email, and submit to Warp Bay exactly as before. Its successful Warp Bay `userId` is already saved as `warpbayUserId`. The new server-to-server endpoint reads that collection. A separate optional contact-sharing checkbox is saved locally only; it is not passed to Warp Bay or Sheets. Historical registration consent is not treated as permission to share contacts.

In Futurex Admin > Visitor Management > Visitors & Roster, **Website registrations — live source** reads pages of 100 from the original database. No import or registration duplication. This list is source registrations, not attendance; historical records in the source collection may appear because that schema has no event field. Existing manual roster import remains available.

Automatic scan linking requires the QR's second field to be the provider's returned `userId`, verified by the organizer with Warp Bay. The existing QR parser expects five tab-separated fields and the OMI 2027 prefix. The lookup requires one exact provider ID (lower/upper hexadecimal), a confirmed synced status, registration consent, and matching name/company/designation (case/whitespace normalized). If a provider ID is missing, ambiguous, or different, no automatic identity match occurs. Manual authorized roster verification remains the fallback. No fuzzy name lookup or new registration. The existing local record is updated in place by exact badge identity; an existing conflicting email or registration ID is not merged automatically. The linked source record's email, phone, interests and company fields are copied as a snapshot; later edits at the source do not automatically refresh existing linked profiles. The live roster always reads the source directly.

A website match can approve the identity for booth capture and private networking, but **not entrance admission**: the exact full badge must still be verified through the authorized Warp Bay roster. An unknown badge may still be captured as an unverified booth lead. Admin-only private access email can be sent after a badge is linked; no new OTP system or bulk visitor-account creation in this patch. The existing visitor portal, lead ratings/notes, followups, offline queue, meetings, and messaging remain in place. On a source outage, an unlinked scan stays queued for retry (503), not silently marked verified. QR-only basic details remain available offline. Historical or opted-out contact details remain private to the organizer, unless a documented permission is recorded using the admin contact-sharing control. Existing exported files cannot be remotely revoked.

## Deployment order (staging first)
1. Stop both dev servers. Back up source/portal databases and current code. Merge only each patch into the matching project root. Do not copy one project's src over the other.
2. Generate one shared random secret locally, e.g. Git Bash:
   `node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))" | clip.exe`
   Paste the same secret into each project's server-only environment; never commit or send it in chat.
3. Odisha Mining website:
   `FUTUREX_VISITOR_SYNC_SECRET=<same random secret>`
   Run `node scripts/visitor-source-index.mjs` after confirming the intended database (adds nonunique index only). `npx tsc --noEmit`; `npm run build`. Deploy this project first. The new endpoint is `/api/internal/visitor-directory`; POST only, bearer secret, no-store; no browser credentials.
4. Futurex portal: run `npx tsx scripts/visitor-source-event-id.ts` against the intended database. Copy the printed current event ID, not database credentials.
   Configure:
   ```
   FUTUREX_VISITOR_SOURCE_URL=https://odishaminingexpo.com/api/internal/visitor-directory
   FUTUREX_VISITOR_SYNC_SECRET=<same random secret>
   FUTUREX_VISITOR_SOURCE_EVENT_ID=<printed current event ID>
   FUTUREX_WARPBAY_ID_CONFIRMED=false
   EVENT_ENGAGEMENT_ENABLED=true
   WARP_BAY_CAPTURE_ENABLED=true
   VISITOR_NEW_REGISTRATION_ENABLED=false
   VISITOR_ALLOW_TEST_SCANS=true
   ```
   The source URL can be `http://localhost:3001/api/internal/visitor-directory` during local testing with the website dev server on 3001. Never use localhost URL for deployed production. The exact event ID must match the portal's event. Source URL and secret are server-only. No new npm dependencies or lockfile edits.
5. With server stopped and correct DB selected, run `npx tsx scripts/engagement-indexes.ts` to create the new partial unique registration index (and existing engagement indexes). If an index fails, stop and review rather than deleting records/indexes.
6. `npm run lint -- --max-warnings=0`; `npm run typecheck`; `npx vitest run tests/unit/registration-source.test.ts tests/integration/engagement.test.ts`; `npm run check`; `npm run cf:build`. Restart dev server only after install/build commands complete.
7. Admin > Visitors & Roster: Load latest registrations. This works before automatic matching is enabled. On the existing scanner, upload a known badge photo and copy the full decoded QR value into **Check an actual Warp Bay QR mapping**. No visit needs to be saved for this read-only check. Confirm several known examples and the provider's identifier contract before enabling `FUTUREX_WARPBAY_ID_CONFIRMED=true`. Restart/redeploy portal. If sample does not match, get authoritative provider mapping/export; do not guess.
8. Exhibitor scanner: scan existing badge, review identity, rate, add notes, save. My Leads and Visit History should reflect one visitor and each genuine visit. Check historical contact privacy, duplicate retry, existing approvals, PDF/Excel, and offline queue. Admin sees all source contacts; exhibitor sees opted-in contacts only. Test with dummy records/staging. For entrance, separately import full authorized provider roster rows. Production `VISITOR_ALLOW_TEST_SCANS=false`.
9. Deploy only after tests pass; configure server-only variables on each hosting environment (Vercel/Cloudflare). On already prepared scanners, reload online to install updated service worker v3; never clear site data while scans are pending.

## Limitations
No live DB/provider credentials available for verification. The exact relationship between a real QR's second field and `warpbayUserId` is not proven by code alone. Existing provider records without a stored userId need reconciliation. Source database remains authoritative; the linked profile is a snapshot. No bulk creation of local identities, no new OTP login, no new WhatsApp/AI provider activation, no venue LAN server. Existing portal security vulnerabilities are not addressed by this integration. Tests are included but must be run locally with dependencies and services.
