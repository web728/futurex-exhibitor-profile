# Futurex email reliability patch

Apply only the `src/` and `tests/` files in this archive to your project root. They are full replacements based on the supplied archive. No package changes, database migration, DNS changes, or SMTP credential changes. Do not replace any other project files.

## What was found

- `kickOutbox()` uses Next `after()` only. Backoff retries and crashed claims already exist, but the supplied deployment configuration has no scheduled drain. A CLI worker exists but we cannot confirm that it is running in production.
- Forgot password previously queried active accounts only. An invited exhibitor has no password yet, so the old action could return a generic success without queueing anything.
- The delivery log already existed at `/admin/communications`, not `/admin/notifications`. It lacked recipient/type search and provider IDs in the table. Stats omitted null-event messages such as password resets.

## What changed

- Forgot password recovers an existing, valid invitation for an invited exhibitor whose company remains active. It does not activate the account, issue a new invite, or bypass a revoked/expired/withheld invitation. For these cases use admin Resend Invite. Active accounts still get normal 60-minute reset tokens; rate limits and single-use checks are unchanged. Public responses remain generic.
- Outbox validates invite/reset token status and account eligibility before sending. Expired, used, replaced or revoked links are marked failed with instructions to request a fresh link. Auth link checks add database reads only to auth email delivery, not the normal page load.
- Existing retry backoff and five delivery-attempt limit retained. Claim writes are fenced by lease/attempt; lease extended to five minutes. Inline and manual drains stop starting new messages after their time budget. A time budget is not a hard timeout for a send already in progress. SMTP cannot guarantee exactly-once delivery after a crash between acceptance and persistence.
- Admin recipient/type/status filtering, provider message ID, accepted timestamp, next retry, SMTP response code/error details. `sent` remains the internal status; Accepted is the UI label, not proof of inbox delivery. Existing admin queue actions enforce admin role; retry respects existing event/null-event listing scope. Failed/skipped retries also trigger a background drain.
- Production requires an explicit EMAIL_PROVIDER, preventing silent local simulation when that variable is missing. Keep EMAIL_PROVIDER=smtp on the existing production hosts.
- New secret-protected GET `/api/internal/outbox` endpoint for a scheduled drain. No scheduler is automatically enabled by copying the patch.

## Test locally first

Use your existing full working repository and its installed dependencies; this archive is not a standalone project.

```bash
npm run check
npm run cf:build
```

New regression cases are included in auth and reports-comms integration tests. They were syntax-checked only; full tests/builds could not be run in the supplied source-only environment. Do not use a production database for automated tests.

## Required production scheduler setup (choose one)

Keep current SMTP configuration and OUTBOX_INLINE=true. Configure the scheduled drain on the Vercel production deployment (the host with observed SMTP acceptance). Use a single scheduler for this shared MongoDB queue, rather than adding redundant cron jobs on both platforms.

1. Generate a random secret locally using `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Do not share it or commit it.
2. Add `CRON_SECRET` in Vercel Project Settings > Environment Variables, Production. Redeploy the patched application after adding the variable.
3. If your Vercel plan supports per-minute cron, merge `{"crons":[{"path":"/api/internal/outbox","schedule":"* * * * *"}]}` into your root `vercel.json`, preserving any existing settings. The optional sample `vercel-cron.example.json` is not automatically used. Vercel passes the secret in the Authorization header. Check the job in the Vercel dashboard after deployment.
4. If per-minute Vercel cron is unavailable, use a trusted external scheduler that supports a custom HTTP Authorization header, calling the same production endpoint every minute with `Authorization: Bearer YOUR_CRON_SECRET`. Do not place the secret in the URL. Do not enable both options. Alternatively, operate the existing `npm run outbox:worker` continuously on a trusted persistent server with production SMTP and DB configuration, not on an ephemeral request function. Review the existing script's index synchronization before running it against production.
5. Check that an unauthenticated call returns 401 (or 503 if secret not configured). An authenticated call should return aggregate queue counts only. Test against staging first; an authenticated production call really processes queued mail. Monitor `[outbox] scheduled summary` in Vercel logs. A successful deployment alone does not activate an external scheduler.

## Production smoke test

- On a controlled invited test account, request forgot password before accepting the invite. Confirm that the original invitation is recovered. Revoked or expired invites must still require admin resend.
- On a controlled active account, request one reset, receive it, and complete the reset. Confirm single-use behavior. Never use a real customer's account for password-changing tests.
- Open `/admin/communications#delivery-log`, search the affected registered login email, and filter Invitation or Password reset. Review status, attempts, next retry and provider ID. A failed expired link requires a fresh request, not replaying the expired email.
- For a missing queue record, inspect `[auth:reset]` diagnostic outcomes. Trace is the first 16 characters of SHA-256 of normalized email, not the password/token. Use the exact registered login email. A generic public success intentionally does not disclose account eligibility.
- For SMTP Accepted but no inbox email, use Google Workspace Email Log Search by recipient or provider message ID and time. Check spam/quarantine, bounces, recipient restrictions and actual SPF/DKIM/DMARC results. SMTP acceptance is not confirmed inbox delivery. This patch does not add provider delivery webhooks.
- Avoid bulk resend of all customers. Verify a few affected recipients first. Check both hosts if both are live. Cloudflare SMTP compatibility and production delivery need separate live checks.

## Scope / limitations

No changes to QR/PDF, billing, social links, stall/clearance rules, existing data schemas, SMTP credentials, DNS, Cloudflare configuration, or dependencies. The patch adds no new migration. This is an application reliability/diagnostic fix, not proof that all recipient servers will deliver mail. No live deployment or production DB access was performed. New tests are provided but unexecuted in this environment.
