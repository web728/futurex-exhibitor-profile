# Bulk exhibitor emails and deadline extension
Apply this targeted patch over the project root from the supplied futurex-latest-source.tar.gz. It replaces only 5 existing source files, adds a client component and two tests. Keep your .env and database unchanged. No migration or new package required.

## Extend form deadlines
Sign in as super admin → Exhibitors → Extend Form Deadlines (or Settings → Deadlines).
Choose a future date/time in IST and click Extend All Earlier Deadlines. Earlier published deadlines, including expired ones, become the selected date for every exhibitor. Later deadlines are not shortened; forms with no deadline remain open. Use the existing individual date inputs to change any specific deadline. The exhibitor schedule, dashboard and existing server-side lock checks read the same EventConfig deadlines. No automatic mail is sent by changing deadlines. No submitted contents, drafts, approvals or individual unlocks are altered.

## Resend selected email
Admin → Exhibitors → optionally filter by account status or company → check desired rows (or Select This Page) → Resend Selected Emails → confirm.
The list displays up to 100 rows per page; selection is page-local. Existing Report on Selected remains available.
Invited accounts receive a fresh, single-use 72-hour invitation; old invitation links are revoked. Active accounts receive a login reminder and retain their current password/sessions. Cancelled, deactivated or missing accounts are skipped. Each recipient gets a separate email. The message is queued, not claimed delivered. Communications shows delivery status; use the existing Process Queue / retry controls if necessary. Inline outbox processing handles up to 25 messages per run; the existing scheduled worker or manual processing drains remaining messages.

## Local checks and deployment
Run:
  npm run lint -- --max-warnings=0
  npm run typecheck
  npm run test:unit
  npx vitest run tests/integration/bulk-exhibitor-admin.test.ts
  npm run build
  npm run cf:build

Actual checks in the delivery workspace: lint and typecheck passed; 67 unit tests passed; Next production build passed. New integration tests were written but could not start MongoDB in this environment (8.2 tcmalloc CPU discovery failure; 7.0 runner /tmp startup failure). No production database or SMTP credentials were used, and no real emails were sent. Verify the integration tests on your own machine and test a single selected account before bulk mailing. No deployment or Git push has been performed.
