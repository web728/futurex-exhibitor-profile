# Futurex clearance withdrawal and status update

Apply after the previous Admin direct approval patch. Back up or commit current local work and extract into the project root containing package.json; replace matching files. No new packages, environment variables or manual migration. An optional possession withdrawal timestamp is added to existing clearance records.

## Behavior
- Exhibitor list, admin details, dashboard and exhibitor portal distinguish Forms & Profile Completion, Payment and Clearance status. The percentage refers to forms/profile/stall, not a promise that payment or all clearance requirements are satisfied.
- Admin/Super Admin keep direct approval rights. Withdrawing full payment removes a dependent bonafide release and resets approved possession to awaiting approval, without deleting its submitted revision. Old possession/bonafide document downloads are blocked; reconfirming payment alone does not reissue a withdrawn document.
- Withdrawing organizer or contractor dues (unless contractor is not applicable) clears dependent exit release and revokes an approved exit pass. Withdrawing exit release itself revokes an approved exit pass. Entry/temporary removal passes and unrelated valid clearances are not reset. Payment withdrawal does not itself withdraw independently confirmed dues.
- A correction email and portal notification are queued for the affected exhibitor's account(s); admin receives an in-portal notice. The acting admin, reason and timestamp are audited. Previously delivered emails or printed PDFs cannot be recalled.
- For a payment previously withdrawn under the old code, open its exhibitor page > Clearances > Send Withdrawal Correction. This sends a correction for that company and repairs stale possession/bonafide approvals. Do not click Approve Payment Directly for a mistaken payment. Existing records are not bulk-mutated at installation. Existing stale possession without valid payment is displayed as pending and its PDF blocked. Reapproval requires a valid payment and existing design requirements.

## Test and deploy
    npm run lint -- --max-warnings=0
    npm run typecheck
    npm run test:unit
    npx vitest run tests/integration/official-documents.test.ts tests/integration/passes.test.ts tests/integration/modules.test.ts tests/integration/department-approval.test.ts
    npm run cf:build

Fresh workspace results: lint, TypeScript, 82 unit tests and Next.js production build passed. Database integration tests could not start because MongoMemoryServer exited with SIGABRT; run locally before pushing. Cloudflare packaging and live email delivery were not tested. No production records or emails were changed by creating this patch.
