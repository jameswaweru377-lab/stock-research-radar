# Mobile access and notification boundaries

## Working browser/mobile features

The responsive Next.js workspace supports modern mobile browsers. Its manifest and original 192/512 PNG icons allow install options in browsers which support web app installation. On HTTPS or localhost, `PwaRegistration` registers `/sw.js`; the worker only handles same-origin GET document navigation. It fetches documents with `cache: "no-store"` and returns an honest static offline message if the network fails. It never caches API responses, pages containing research observations, paper balances, or personal notes. No background push receiver or scheduler is installed.

Open **Notifications** (`/notifications`) on a supported browser:

- **Research reports:** opt in to locally store at most 20 report-ready summaries. A manually generated digest records its UTC generation time and coverage counts only. The notification history contains no ticker, quote value, issuer name, filing link, credentials, or private watchlist data.
- **Paper risk controls:** opt in to show active risk conditions derived from replaying the validated hypothetical paper ledger in browser storage. Active kill switch, 15% drawdown latch, or current concentration breach notices are simulation-only. No market price or actual account is inferred. Missing, invalid or blocked storage never produces a fabricated risk notice.
- **Nightly reviews:** opt in to locally display the status of an explicitly imported, validated nightly review artifact. This is not evidence of a scheduled or live review.
- **Read status:** mark individual notices or all local notices as read. This does not resolve a risk gate, change a portfolio, or submit an order.
- **Report-history deletion:** use the explicit clear control to remove the generic report summaries and their read markers. No portfolio or imported evidence is deleted.

All in-app category preferences default to off. Preferences, read IDs and generic report summaries remain in browser storage, bounded and validated. Disabling report notices prevents future summary collection; previous summaries remain until explicitly cleared. A corrupt preference record is not overwritten and collection stays disabled. Clearing site/browser data removes local state. There is no server-backed sync or identity for these notices.

Separate, optional **foreground browser notifications** use an app-level consent switch and the browser's permission. Permission is requested only when the user explicitly clicks Enable in the installed workspace; nothing is requested on page load. A generic report-ready notification is requested only after manual report generation, while the tab is visible, with granted browser permission and explicit app opt-in. Disable stops future foreground delivery. Denied or unsupported permissions fail closed. OS delivery and installation depend on the browser and platform; actual device delivery has not been verified.

## Background push is deliberately unavailable

The current app has no authenticated subscription endpoint, verified server VAPID identity, consent registry, or push delivery transport. The UI therefore does not subscribe, request permission on behalf of a background service, or imply delivery when closed. No push credentials, third-party service accounts, paid messaging products, device tokens, private endpoint URLs or secret keys are introduced in this release.

Before implementing background push, independently validate all of these requirements under the project's USD 0 budget:

1. The owner explicitly approves the transport and no-cost deployment limits. Use an authenticated, origin-checked first-party subscribe/unsubscribe endpoint with server-side ownership and request limits. Browser support alone is insufficient.
2. Configure a real server-only VAPID private key and contact identity. Expose only the matching public push application key to a secure origin. Verify HTTPS, service-worker registration, push API support, and user initiation before subscription.
3. Record purpose-specific authenticated consent with timestamp, category and revocation. Keep endpoint URLs and subscription encryption keys out of Git, public JSON, logs, caches and other users' records. Encrypt sensitive token material at rest under an owner-approved persistence model.
4. Implement consent revocation and device deduplication, expiration, stale endpoint removal, bounded retries, and rate controls. No subscription may be re-created automatically after a user revokes permission.
5. Only use a verified nightly report artifact or a separately approved authenticated simulation risk event as evidence. Never convert missing market observations to price moves, send an individualized buy notification, or connect notification delivery to real order submission.
6. Send minimal generic notification text, not private account/portfolio details or a ticker/price payload. Validate the notification click target as a fixed same-origin route. The worker must not cache research responses or accept untrusted push destinations.
7. Add tests for missing server configuration, denied/revoked consent, cross-user ownership, invalid/expired subscriptions, duplicate delivery, quota limits, malicious payloads, and worker offline behavior; then verify with the owner's explicitly consenting device.

Until those gates pass with a real no-cost transport, the product remains an in-app and foreground-only notice center. No scheduler, actual background transmission, paid account or production subscription is provisioned.

## Native mobile app status

Flutter and Dart executables were not installed in the implementation environment. A native mobile build, Android/iOS signing, app-store publication, and push delivery were not verified. No untested native project or app-store registration was introduced. The installed/responsive PWA is the mobile access path today.

A future native client should consume the owner's verified HTTPS read-only research endpoints, use transparent source labels, handle unavailable/dated data and offline state, and never bundle server keys. Build and test native clients only after compatible SDKs and a no-cost distribution route are available. Store credentials and any authenticated personal state under a separately reviewed security model; native/mobile scope does not authorize brokerage connectivity or automated trading.
