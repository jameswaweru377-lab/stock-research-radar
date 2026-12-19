# Optional Motley Fool RSS reader

This private Today-page reader uses the public Foolwatch RSS endpoint verified in Chrome on 2026-12-19. It requires no additional account, payment, private API key, database migration, or scheduled job. The `foolwatch-feed` identifier is part of the public feed URL, not a private credential.

The feed contains editorial opinions as well as news. Only headline, article link, timestamp, and explicit exchange ticker categories are shown. No article body is retained. This reader never contributes to Alpaca evidence, material-development alerts, ranking or scores.

The publisher's [current rules](https://www.fool.com/legal/terms-and-conditions/fool-rules/) restrict automated collection and reposting. RSS-specific permission for this hosted private reader has not been confirmed. Keep `RADAR_FOOL_RSS_ENABLED=false` (default) until that permission is verified. Then set the server-side runtime variable to `true` in the existing Cloudflare Worker, only with the private site and owner account configured. No public demo access. Remove the flag or set false to disable.

Requests are on demand while Today is visible, with a ten-minute per-isolate cache and failure backoff, bounded response size and eight-second timeout. Coverage is limited to the feed's newest entries from the previous 72 hours; this does not represent all market news. No guarantees of freshness or availability.

For troubleshooting, filter the production Worker logs for `radar.fool_rss.unavailable`. Each failed upstream attempt logs only a fixed reason and, for HTTP failures, the numeric upstream status. Cached failures do not log again. No feed content, response headers, or error messages are logged.
