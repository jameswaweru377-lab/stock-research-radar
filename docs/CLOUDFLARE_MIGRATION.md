# Cloudflare migration

The previous Next.js/Vercel build remains available. Cloudflare Workers uses vinext with no persistent response cache or paid bindings. Do not deploy private portfolio data before checking owner-only access. Runtime configuration enables the owner-only gate, and CI uses no live credentials.

## Validation
- `npm ci`, `npm run typecheck`, `npm run lint`, `npm test`, `npm run build` and `npm run build:vinext`.
- Verify anonymous requests redirect to /login, API requests return 401, and authenticated access works only for the authorized owner.
- Store provider keys as Worker secrets, never in build logs or repository files. Verify OAuth redirect allowlists and owner session refresh before cutover.
- Port the three Vercel cron schedules only after authenticated operation is verified. Avoid running both production ingestion schedules at once.
- The $0 Workers plan has tight CPU and subrequest limits. Retain Vercel until real traffic, API and authentication checks pass. Free hosting does not change market-data provider latency.

## Staging deployment
The provisioned Worker is `stock-research-radar` at https://stock-research-radar.jameswaweru377.workers.dev. It is connected to `cloudflare-migration` until functional verification is complete. The initial framework scanner, standard CI, native build, and unauthenticated local runtime preflight passed. The Worker must be verified independently after deployment and before loading production secrets.