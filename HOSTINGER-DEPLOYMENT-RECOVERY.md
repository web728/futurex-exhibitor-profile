# Hostinger — cumulative production recovery

Use this full source archive instead of the earlier email/upload ZIP. It contains all previous targeted fixes and the changes for the runtime errors reported in the December 22 log.

## What was observed

- Auth.js reported successful authentication before Next.js logged `failed to get redirect response TypeError: fetch failed`. The framework attempts an internal HTTP fetch to optimize same-app server-action redirects. The log does not identify the exact Hostinger network/proxy cause.
- `Failed to find Server Action ... older or newer deployment` is consistent with a browser using JS from a previous deployment.
- `CredentialsSignin` and password mismatch are normal rejected logins; they have not been bypassed.
- SMTP accepted multiple messages; acceptance is not a guarantee of inbox delivery. Failed or stale outbox deliveries must be inspected individually.

## Changes

Successful login, logout, invitation acceptance, password reset/change and company deletion now return an explicit same-origin destination and the browser performs a full document navigation after the completed action. Authentication still uses Auth.js, including its secure cookie changes, credential validation, session revocation and existing rate limiting. Root-page role routing is unchanged. Server-side access checks and normal page redirects still apply. Form success messages show when a page is opening. The error screen offers a full reload without replaying a potentially completed mutation.

The build script retains webpack and assigns a fresh Next.js deployment ID to the build unless an externally supplied NEXT_DEPLOYMENT_ID is provided. Do not manually configure a fixed shared ID across releases. It allows Next.js to detect version skew in supported navigations; it cannot guarantee that a stale, in-flight form submission will be recoverable. Reload old tabs after a release. Check the record before retrying any failed save/delete.

## Deploy

1. Back up the current source and leave your local .env file intact. Extract this source into the existing project, overwriting matching files; it contains no node_modules or production credentials. Do not replace any live database with a demo.
2. Use Node 22.12+; run npm ci, npm run lint -- --max-warnings=0, npm run typecheck, npm run test:unit and npm run build before pushing.
3. Hostinger build command remains npm run build and output directory .next. Keep existing HTTPS domain, DB, SMTP and R2 credentials. Set APP_URL=https://portal.odishaminingexpo.com, AUTH_URL=https://portal.odishaminingexpo.com and AUTH_TRUST_HOST=true on the trusted Hostinger reverse proxy. Keep AUTH_SECRET and PASS_QR_SECRET unchanged.
4. Follow HOSTINGER-EMAIL-UPLOAD-FIX.md for the background outbox and storage settings. In particular OUTBOX_BACKGROUND_WORKER=true, OUTBOX_INLINE=true, OUTBOX_POLL_SECONDS=10, EMAIL_PROVIDER=smtp on the persistent Hostinger app. Set STORAGE_PROVIDER=s3 for the existing R2 bucket. Do not set provider values differently if the actual service is not SMTP or R2.
5. Deploy the new commit; open a fresh browser tab, or Ctrl+Shift+R on the existing page. Test admin and exhibitor login/logout, then one reset email, one small PDF/image upload, and a selected bulk of 2–3 recipients. Check the resulting records and logs; don't repeat all bulk emails.

No live deployment was performed here. Actual Hostinger, Atlas, SMTP and R2 behavior still needs the above post-deploy testing. An unrelated request that fails still needs its runtime stack trace and support reference. The upstream dependency audit should be reviewed separately; do not run npm audit fix --force against production blindly.
