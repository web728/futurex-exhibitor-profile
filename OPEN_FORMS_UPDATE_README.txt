FUTUREX — SUBMISSION-FIRST WORKFLOW PATCH
Based on the latest supplied futurex-open-forms-source.zip (actually a tar archive).

INSTALL: Extract this ZIP into your existing project root, replacing only the included src/ and tests/ files. No files need deleting. Do not replace deployment configs or .env. No dependency changes or migrations.

CHANGES: Exit Gate Pass creation, draft and submission no longer require dues clearance. Admin rejection and requests for changes are allowed before clearance; approval still requires exit release. Existing document download and QR approval checks are unchanged. Pending possession document links to its existing form; bonafide remains an organizer-issued certificate, not a separate exhibitor form. Admin exit review reconciles against latest submitted entry; approval stores refreshed reconciliation warnings. Other modules, stall applicability, deadlines and required-field validation unchanged. Existing records untouched until ordinary user actions.

VERIFY:
  npm run lint
  npm run typecheck
  npx vitest run tests/integration/passes.test.ts tests/integration/modules.test.ts
  npx playwright test tests/e2e/exhibitor.spec.ts
  npm run check
  npm run cf:build
Run browser tests against the configured isolated demo/test environment, not production data. Test exit before entry/clearance, draft, submit, reject/request changes, blocked approval before clearance, approval after clearance, PDF and QR. Test mobile layout and existing login redirect.

VALIDATION HERE: 8 changed TS/TSX files transpiled with zero syntax diagnostics; git diff whitespace check passed with CRLF-aware settings; mocked service smoke test passed (early creation, save, submission, ownership, clearance approval gate, review, late entry reconciliation, QR). ZIP archive verified. Full dependency-aware typecheck, real MongoDB integration, Playwright, Next/OpenNext build and live performance not run: dependencies and full project build/test configs were not supplied.
