# Hostinger — email queue and private upload reliability

## Apply
This is the complete source from the supplied ZIP, with targeted changes. Keep your existing local .env and all production credentials. Do not run bootstrap, seed, restore, or reset against production. No database schema change is required. The existing webpack build and development-only Cloudflare hook are preserved.

In Hostinger, add the following variables to the **exhibitor portal** app, not the separate finance portal:
```env
OUTBOX_BACKGROUND_WORKER=true
OUTBOX_POLL_SECONDS=10
OUTBOX_INLINE=true
EMAIL_PROVIDER=smtp
```
Keep the existing valid SMTP credentials, server, matching port/TLS, APP_URL/AUTH_URL, MongoDB and R2 values. APP_URL and AUTH_URL must be absolute HTTPS URLs for this particular portal. If using the existing R2 bucket, STORAGE_PROVIDER=s3, S3_REGION=auto, S3_ENDPOINT is its HTTPS API endpoint, and S3_BUCKET is the existing bucket. Do not change bucket or migrate existing files. Access credentials need read/write for the existing private bucket. Do not use a public bucket.

The background worker is explicitly enabled only on persistent Node.js production hosting. It wakes at startup, periodically drains eligible messages even if nobody is logged in, and resumes backlog promptly. It reuses one SMTP connection per batch and closes it after the drain. Password resets receive priority with periodic FIFO claims for fairness. Atomic leases, idempotency and expiration checks are retained. No automatic replay of already accepted emails or expired reset links occurs.

Keep this variable disabled on Cloudflare and serverless deployments. If multiple deployments share MongoDB, prefer one persistent worker; the existing authenticated cron route and standalone script remain supported. When the application is suspended or terminated, its embedded worker cannot run. If hosting stops or idles the app, configure a trusted scheduler to call /api/internal/outbox with Authorization: Bearer [CRON_SECRET], or use the standalone worker on a persistent host. Do not put credentials in URLs.

After deployment, look in runtime logs for:
- [outbox] background worker enabled
- [outbox] background summary
- [mail] SMTP message accepted
- [outbox] Delivery failed

Communications shows pending, retrying, failed, simulated and accepted records; SMTP accepted is not confirmed inbox delivery. Retry only individual failed messages; for expired auth links request a fresh invitation/reset. Try one test invitation, one forgot-password request and then a small selected bulk group before sending to all exhibitors. SMTP provider throttling, recipient rejection and spam filtering can still cause delay. Review provider errors before changing credentials or launching another bulk send.

## Uploads
The archive's R2 endpoint previously received an explicit SSE-S3 header not supported by R2. R2 encrypts data automatically at rest. The new code only omits that header for genuine HTTPS R2 API endpoints; AWS S3 keeps AES256. AWS SDK optional checksums are set to WHEN_REQUIRED on R2. All existing size limits, MIME signatures, PDF safety restrictions, deadline locks, private access and ownership remain.
Test an ordinary 90 KB PNG/JPG logo and 90 KB PDF brochure in an open Directory and Marketing form, and a valid PDF in Stall Design. A brochure must be PDF; photos are PNG/JPG. Upload then save the corresponding form. A storage failure now shows a specific temporary storage message and logs safe provider status/error codes, without credentials. HTTP 413 is a proxy request-size limit, not a storage provider response. For origin failures, ensure APP_URL matches the exact live HTTPS origin. No cross-origin authorization rules were relaxed.

## Repository security
The original tracked .env.example and DEPLOYMENT.md contained a MongoDB database credential. These copies are replaced with placeholders. Rotate that database user password in Atlas, update MONGODB_URI on every legitimate deployment and local environment, and invalidate the old credential. Coordinate this with other live applications first. Removing the text from the new ZIP does not remove old Git history. No live credentials were changed by this update.
