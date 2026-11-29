# Progressive edge frontend

Cloudflare serves the public login document and its small stylesheet and script directly. The login does not need a Vercel page-render request. Allowlisted public icons, manifest and font may also be served through the existing Workers assets binding; a missing asset falls back to Vercel. Only GET and HEAD are local. The login document is never cached.

Both Google OAuth and email/password use the existing Vercel authentication endpoints. No authentication secret, private page, user data or research calculation is stored or handled by the frontend. Next.js server-component navigation remains at the origin, and private API routes retain the gateway's existing cookie and same-origin checks.

To revert: set RADAR_EDGE_LOGIN_ENABLED to false in cloudflare.config.ts and deploy the Cloudflare branch, or roll back the Worker deployment. The original Vercel login remains available. Do not change job schedules, AI budgets or the processing backend for this rollout.

Verify /login returns X-Radar-Origin: cloudflare and X-Radar-Frontend: edge-login; the login script and stylesheet are same-origin. Check /healthz and /workflowz without running a research or AI job. Private pages and the existing auth API must still reach Vercel. Future protected frontend routes require a separate authenticated data contract before moving them.
