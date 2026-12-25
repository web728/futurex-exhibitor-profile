# Login, session and account-email recovery — 23 December 2026
Baseline: the complete 22 December bulk-email-409 archive. All previous portal modules, admin upload previews and payment/technical workflow remain in the archive.

## What the logs show
- Many `authenticate:ok` events mean password verification succeeded. They don't prove the browser received or retained the session cookie. Some `Account unavailable` and `no_eligible_account` events indicate accounts that cannot currently authenticate/recover (unknown registered login, deactivated, or invitation not activated). A fresh password must still be verified; never bypass role/company guards.
- SMTP accepted and outbox sent indicate provider acceptance, not guaranteed inbox receipt. The earlier failed account-link rows were rejected before delivery when the token expired, was consumed, or was superseded; older Unauthorized entries are provider failures. Old historical statuses are preserved.

## Changes
- Login, activation, reset, change, forgot and logout use the stable same-origin JSON POST /api/account-access. No build-specific Server Action reference is invoked by these forms. Auth.js still handles cookies and credentials; request-origin CSRF validation and role/session guards remain enforced. New session diagnostics log non-identifying reason codes only. Private account routes and Auth.js API are no-store. HTTPS configured origin selects secure session cookies.
- Successful credential verification checks current-event exhibitor membership before issuing authentication and populates missing legacy session version atomically. Password mutations compare the account version and revoke outstanding links, with the usual single-use and session invalidation guarantees. Revocation is not disabled. Login/reset aggregate IP limits are raised for shared expo networks while per-account limits are kept.
- Password reset uses a short database lease per account to serialize generation; repeated requests while the previous link remains valid reuse its queued message, with a 60-second resend cooldown. Pending or processing mail keeps its lease and existing retry/backoff. A new link is issued if one is unavailable or close to expiry. Bulk invitation requests preserve already queued valid invitations. Expired/revoked/used messages cannot be retried directly. Existing intentionally revoked or withheld invitations remain organizer-controlled.
- All email producers lazily start the opt-in persistent outbox worker, not just bulk mail. Other hosts may continue using scheduled outbox processing. Old mail and records are never deleted or marked as delivered artificially.
- Invalid reset page gives a clear sign-in or fresh-link path; database outages are not rendered as an expired invitation.

## Hostinger configuration (persistent Node hosting)
APP_URL=https://portal.odishaminingexpo.com
AUTH_URL=https://portal.odishaminingexpo.com
AUTH_TRUST_HOST=true
OUTBOX_INLINE=true
OUTBOX_BACKGROUND_WORKER=true
OUTBOX_POLL_SECONDS=10
EMAIL_PROVIDER=smtp

Keep the existing AUTH_SECRET stable across redeploys and instances, and keep existing SMTP, MongoDB, storage and QR secrets. Do not paste secrets into Git. If a host proxy/CDN caches auth HTML or API responses, disable caching for dynamic pages; static hashed assets can be cached. Use one coherent build per active instance. The cookie name may change if the old proxy configuration incorrectly treated HTTPS as HTTP; a single fresh sign-in may be needed after deployment.

Run npm ci, npm run lint -- --max-warnings=0, npm run typecheck, npm run test:unit, npx vitest run tests/integration/auth.test.ts tests/integration/reports-comms.test.ts tests/integration/bulk-exhibitor-admin.test.ts, npm run build. Redeploy. Hard refresh one time and verify Network POST /api/account-access, a successful login response, Set-Cookie on HTTPS, then GET /portal or /admin. Test active account forgot password twice (same link), reset once, then log in with new password; old sessions and used links must be rejected. Check Communications and Hostinger logs for worker enablement/SMTP acceptance and new auth:session reason codes. If no eligible account, check the actual account email, active/invited status and current event membership; use explicit admin resend if an invitation expired or was revoked. Do not resend 31 historical failed rows blindly.

No deployment, live database mutation or real email delivery has been performed by this update. MongoDB integration and load testing must run on a working local/staging database before production sign-off. SMTP delivery is not guaranteed by code.
