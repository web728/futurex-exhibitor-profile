Futurex Downloads & Resources – booking-based update

Apply on top of the earlier invitation patch. Copy only src/ and tests/ into your Futurex project, replacing matching files. The existing public/brand/invite.png, portal layout, invitation-logo endpoint and Montserrat imports must remain installed. No package or environment changes.

Logo box 550 x 180 (previously 500 x 160), centered at the same position. Hall text baseline 317 instead of 315; stall text unchanged. Original artwork remains unchanged.

Booking eligibility: indoor_shell only for specifications, indoor_bare/outdoor_bare/no allocation invitation only. PDF and preview served from an authenticated, booking-checked GET endpoint. Exact supplied HTML PDF/preview are embedded in a server-only module to avoid filesystem/bundling differences; about 1.6 MB of decoded assets, not in the browser JS. PDF is delivered unchanged.

Test: npm run typecheck; npx vitest run tests/unit/invitation.test.ts; npm run check; npm run cf:build; npx playwright test tests/e2e/invitation.spec.ts. Verify shell/bare login, PDF, previews and PNG download on desktop/mobile before pushing.

Verified here: syntax transpilation, standalone helper and fallback-font canvas tests, original PDF/preview byte comparison, PDF one-page render. Not verified here: full Next.js typecheck/build, Playwright, actual Montserrat browser rendering or live deployment.
