# Owner notification audit

Baseline: main at 44b42f7 (#206). No production writes, device registration or sends were performed.

- NotificationCenter and notification-preferences derive report, paper-risk and nightly notices in localStorage, including read markers. Research and chart alert lists are separate browser features. The current site-header bell links to /notifications but has no unread badge.
- WebPushControls checks owner/storage/browser readiness and requests consent only from an explicit device-enable action. It supports disabling one device and revoking all devices.
- /api/account/push delegates to web-push-server. The subscription store is Supabase Postgres, provisioned by drizzle/0006_studio_web_push.sql, not an independent Drizzle runtime. The private schema stores AES-GCM encrypted endpoints, endpoint digests, expiry, consent timestamps and last attempted session. Its RPCs are scoped to a dedicated token and owner; four devices maximum. 404/410 responses trigger cleanup.
- The existing VAPID sender performs an empty-body POST. It does not store the p256dh/auth keys necessary for encrypted individualized payloads. The service worker ignores payloads and opens /reports. Extending this path requires explicit renewed consent with encryption keys and an authenticated payload implementation; old subscriptions must not receive misleading daily-report text for alerts.
- The push endpoint verifies the legacy radar-account cookie independently with Supabase Auth. The current private-site account flow uses the root-scoped radar-access cookie instead. This mismatch must be corrected without weakening owner verification or MFA guards. The two configured owner identifiers must match before delivery.
- /api/studio/push-cron delegates to the native cron handler; push-cron.ts requires a verified archived prior New York session. The existing app scheduled.mjs coordinates report and momentum jobs on the 15-minute trigger, gated by workflow settings and a report token. It does not run the requested inbox engine.
- Account watchlists are public.radar_watchlist_items with authenticated user_id-scoped RLS and explicit grants (0002). Use the same pattern for inbox reads, with only read_at update permission and server-only insertion. Do not depend on push configuration for storing inbox rows.
- The mobile documentation explicitly says live device delivery has not been independently verified. Production owner consent/storage and OS receipt remain unverified; no real send should be attempted before the draft is reviewed and deployed.

## Remaining implementation
1. Owner-only inbox migration, API, visible-tab refresh, badge and merged local history.
2. Extend consent and encrypted Web Push payload delivery, add optional Telegram and bounded retries.
3. Add the snapshot-driven alert engine and regular-live listings phase with freshness and noise gates.
4. Account-synced settings and test notification.
5. Integration tests, CI, synthetic screenshots and post-merge verification. No deployment in this draft.
