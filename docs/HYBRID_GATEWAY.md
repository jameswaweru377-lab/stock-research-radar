# Cloudflare gateway + Vercel application

Production gateway: https://stock-research-radar.jameswaweru377.workers.dev
Direct fallback and origin: https://stock-research-radar.vercel.app

Cloudflare streams requests to the fixed Vercel origin. Vercel retains all authentication, research, API/provider I/O, scheduled jobs, budgets, AI calls and storage access. No API keys or new scheduled jobs are used by the Worker. Only explicitly immutable public Next.js assets qualify for edge caching; personal HTML, OAuth, API responses and cookies never enter that cache. Vercel receives only allowlisted browser headers and Radar session cookies, and redirects are never automatically followed. Expected internal redirects are rewritten to the gateway. Cross-origin mutations and cron routes are blocked at the gateway.

For Google sign-in, the Supabase Authentication URL Configuration must explicitly allow https://stock-research-radar.jameswaweru377.workers.dev/api/auth/callback alongside the original Vercel callback. No broader wildcard is required. Do not disable Vercel owner-only access. The two hosts have independent host-only cookie sessions; sign in again on the alternate host as necessary. The direct Vercel URL remains unaffected.

Health: GET /healthz is handled locally; it never invokes Vercel or an AI model. Proxied responses include X-Radar-Gateway: cloudflare and X-Radar-Origin: vercel, with X-Radar-Cache: HIT, MISS or BYPASS. Forwarded traffic still counts toward Vercel and upstream provider usage. Scheduled compute remains on Vercel only. Keep free-tier settings; no upgrade or paid infrastructure is required.

Unit tests use an injected mock upstream/cache. Local CI verifies local health and rejection of unrecognized hosts, without calling the production app or paid APIs.
