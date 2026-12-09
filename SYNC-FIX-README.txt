FUTUREX EXHIBITOR CONNECT - FORM SYNC FIX

Install: stop dev server, back up your working tree, extract patch ZIP into project root (overwrite matching src and tests files). Full-source ZIP is a separate clean copy of the uploaded source with the same updates; use the patch for existing projects. No package or environment changes required.

Changes: serialize form saves, carry latest version after successful mutations, keep unsaved fields, handle placeholder version zero, refresh clean visible pages every 20 seconds and notify same-browser tabs on changes, redirect successful company deletion to exhibitor list, add approved Exit Gate Pass to Downloads, improve conflict/network/missing page messages and catalogue asset fallback.

Sync is not a persistent WebSocket. Refresh is intentionally paused while editing, saving, offline or hidden; real concurrent edits still require reconciliation. Reports/settings and other unlisted pages are not periodically refreshed.

Verification performed: TypeScript syntax/transpilation for 26 changed files (zero errors); 20 Node assertions for sync helpers; original request-origin, report download form, invitation artwork/rendering, PDF endpoint, official-document service, email outbox/adapters and package manifests byte-identical. npm ci offline failed due to uncached dependency zod-validation-error, so dependency-aware typecheck, full integration/E2E tests, builds and live services remain unverified. The original reported 404 request URL was not supplied, so its exact cause remains unconfirmed.

Run in Git Bash:
  npm run typecheck
  npx vitest run tests/unit/record-sync.test.ts tests/integration/modules.test.ts
  npm run check
  npm run cf:build
  npx playwright test tests/e2e/record-sync.spec.ts --project=desktop
Use isolated test MongoDB and test email configuration for integration/E2E tests. Do not test irreversible deletion on a real exhibitor.

Manual checks: save and submit Machinery, Furniture and Badges repeatedly without reload; mark Not Required then save again; verify genuine concurrent edits remain protected; approve pass in another session and check Downloads on an idle visible page within the polling interval plus request time; pending/revoked passes must not be downloadable; delete a disposable exhibitor and confirm list redirect; verify report PDF/Excel/ZIP and official-document email attachment regressions.

After tests pass, inspect git status and git diff --check before committing. Do not overwrite existing secrets or deployment environment files.

Changed source/test files:
src/app/actions/admin.ts
src/app/admin/exhibitors/[companyId]/page.tsx
src/app/admin/exhibitors/page.tsx
src/app/error.tsx
src/app/not-found.tsx
src/app/portal/downloads/invitation-editor.tsx
src/app/portal/downloads/official-documents.tsx
src/app/portal/downloads/page.tsx
src/app/portal/passes/[id]/page.tsx
src/components/action-form.tsx
src/components/modules/module-form.tsx
src/components/modules/module-frame.tsx
src/components/modules/simple-forms.tsx
src/components/pass-editor.tsx
src/components/profile-forms.tsx
src/components/shell/app-shell.tsx
src/components/shell/portal-sync.ts
src/lib/record-sync.ts
src/server/errors.ts
src/server/module-page-data.ts
src/server/services/accounts.ts
src/server/services/modules.ts
src/server/services/profile.ts
tests/e2e/record-sync.spec.ts
tests/integration/modules.test.ts
tests/unit/record-sync.test.ts
