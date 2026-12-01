FUTUREX — INR/USD source update

Overlay this archive onto a backed-up working project. Do not delete other project files.
The supplied source archive did not include public assets, package-lock.json, Next/OpenNext/Wrangler config, ESLint or Vitest config. Retain these from the real project.
No new dependencies, no required destructive migration. Existing INR amounts and snapshots are retained; missing USD rates remain unset. Existing paise-named snapshot fields hold integer minor units (cents for USD).
Configure USD prices in Admin > Settings > Catalogue and Admin > Settings (power and deposit). Blank USD rates are unavailable; explicit zero is allowed. GST remains the existing configured rate for both currencies pending organizer review.
Country is derived from saved profile; after a furniture, power or design submission, exhibitors need organizer help to change billing currency. Previous snapshots are not rewritten.
Existing /admin/verify route in the input is a duplicate catalogue page; original QR verification source was not supplied. This update does not restore it.
Validation: TypeScript syntax transpile of 148 source/test files and seven isolated currency assertions. Full dependency-aware typecheck, Vitest, build, browser, Cloudflare runtime, SMTP and latency were not run. New integration test requires the original project test environment.
Run npm run check, npm run cf:build, deploy to a staging Worker using the existing configuration, verify INR and USD orders, rate changes, legacy snapshots, mixed-currency reports, login/logout, repeated requests, mail to controlled recipients and R2 before production.
Cloudflare CPU/memory and external services affect latency; <2s is a target, not a guarantee. Existing Nodemailer and authentication preserved. Outbox retry scheduling still needs verification.
