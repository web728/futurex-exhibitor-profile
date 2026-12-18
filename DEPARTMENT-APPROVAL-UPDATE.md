# Futurex: Technical and Accounts approvals

## Install
This targeted source patch is based on the latest supplied Futurex source plus the bulk-email/deadline update. Back up or commit existing local changes. Extract into the project root (where package.json exists), keeping file paths, and replace matching files. No new dependencies, environment variables or manual database migration are required. Existing approved records are retained. Visitor features remain untouched.

## Setup
Log in as Super Admin. Open Admin Team and invite staff with Technical Team and Accounts Team roles (or change the appropriate existing user role). Use separate staff accounts. They log in via the existing login page and are redirected to their department dashboard.

## Stall design
Bare-stall exhibitor submits the existing design form. Technical Team reviews the submitted PDF, dimensions and fabricator information, and verifies or requests corrections. Admin sees verification details in Approvals and gives final approval. A new submission resets the technical review. Shell stall design requirements are unchanged.

## Payment
After paying using the existing process, exhibitor clicks "I Have Paid — Request Verification" on the dashboard. Accounts Team opens Payment Requests, checks the payment externally and verifies full payment received (or enters a reason if not confirmed). Accounts Team may also verify an existing payment via All Exhibitors. Admin opens Payment Approvals and confirms verified payments. The exhibitor sees final status in the existing dashboard. No amount, balance, UTR, bank integration or automatic payment detection has been added. An already-approved full payment does not need to be verified again.

## Verification
Run from project root:
    npm run lint -- --max-warnings=0
    npm run typecheck
    npm run test:unit
    npx vitest run tests/integration/department-approval.test.ts tests/integration/modules.test.ts tests/integration/official-documents.test.ts
    npm run cf:build

Lint, TypeScript, 69 unit tests and Next.js production build passed in the workspace. The integration test attempt was blocked before execution by MongoMemoryServer exiting with SIGABRT. Run integration tests and Cloudflare build locally before deploying. No live bank, production login, email or cloud deployment testing was done.
