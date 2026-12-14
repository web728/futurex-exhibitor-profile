# Temporarily disable visitor networking

Apply this patch ONLY to Futurex Exhibitor Connect (not the main Odisha Mining website).

Set EVENT_ENGAGEMENT_ENABLED=false in local .env and the deployed environment (Vercel/Cloudflare). Restart or redeploy. The module now defaults to disabled unless explicitly set to true.

The Admin and Exhibitor navigation and dashboard visitor shortcuts are hidden when disabled. Old admin/exhibitor visitor page URLs redirect to their respective dashboards; /visitor redirects to /. Existing engagement API guards reject disabled requests. Existing WhatsApp engagement webhook requires explicit enabling.

The static scanner assets, service worker and IndexedDB pending queue are intentionally preserved. An old direct scanner URL or an installed/offline scanner may still display its cached shell; it cannot successfully submit to the disabled server. Do not clear browser data if unsynced visits need preservation. This patch does not delete database records or change the main exhibition registration website.

Checks:
npm run lint -- --max-warnings=0
npm run typecheck
npx vitest run tests/unit/engagement-enabled.test.ts
npm run build
npm run cf:build

Verify both role sidebars and dashboard, old URLs, and existing exhibitor operations.
Re-enable only in a future edition after native badge integration and testing, by setting EVENT_ENGAGEMENT_ENABLED=true and configuring the relevant features. The existing engagement E2E server explicitly enables the feature for its isolated test environment.
