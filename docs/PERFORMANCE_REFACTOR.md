# Phase 2 performance changes

## Homepage and notifications
- Today no longer starts an earnings-provider read in the server-render critical path. Its existing Coming up card starts the same-origin request after mount; the first render retains official holidays, economic events and confirmed schedule data. The calendar page, estimate rules, provider quotas and failure cooldown remain unchanged. No new periodic request.
- The notification bell and inbox share overlapping requests for the same page. Successful read-status mutations invalidate pending reads before refreshing; outdated responses cannot replace a newer hook reading. No persisted private-cache data, no changes to polling intervals, read authorization or delivery.
- Existing 2-second page-health target remains. Compare existing production health reports (cold/warm, p50/p95, failures) after an authorized merge. The removed calendar wait was capped at 2 seconds; actual production improvements require measurement. No provider-call reduction is assumed beyond eliminated duplicate request paths.
