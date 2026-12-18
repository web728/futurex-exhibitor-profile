# Admin direct approval update

Apply this targeted patch after the previous department approval update. Back up your local changes (particularly the two integration test files), then extract into the project root containing package.json and replace matching files.

## What's changed
- Both Admin and Super Admin can directly approve a submitted stall design without waiting for Technical Team. Open the design review, inspect the submission, select Approve directly (Admin), and record the decision.
- Both Admin and Super Admin can confirm full payment directly after checking receipt externally, even if no Accounts Team review/request exists. Open Exhibitors > company > Clearances, or a pending request in Payment Approvals. Use Approve Payment Directly.
- Existing department logins, verification workflow and final approval remain available. No automatic availability check is needed: either admin role may exercise discretion at any time.
- Direct approvals record the real admin's name/time and an audit entry with approvalPath=direct_admin; they do not fabricate department verification.
- Actual stall design submission, current revision and applicability are still required. Bare-space possession still needs an approved design and final full payment. No bank integration, amount fields, database migration or new environment variables.
- Updated the module integration test setup to use future test-only deadlines, addressing the expired date test failures without changing actual event deadlines.

## Checks before push
    npm run lint -- --max-warnings=0
    npm run typecheck
    npm run test:unit
    npx vitest run tests/integration/department-approval.test.ts tests/integration/modules.test.ts tests/integration/official-documents.test.ts
    npm run cf:build

Fresh workspace results: lint passed, TypeScript passed, 76 unit tests passed (including 7 new direct approval tests), Next.js production build passed. MongoMemoryServer exited with SIGABRT before running integration tests; run those locally. Cloudflare packaging and live deployment have not been tested.
