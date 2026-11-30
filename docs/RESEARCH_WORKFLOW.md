# Research workflow coordination on Cloudflare

## Architecture and rollout

Cloudflare is the primary coordinator. It validates a small declarative policy, chooses the due job from a 15-minute UTC timer, and dispatches only that job to the fixed Vercel processing endpoint. Vercel still owns computation, market and SEC provider calls, financial formulas, history, evidence and Luna. Supabase stores an atomic (job, UTC day) claim shared by both schedulers. Existing native Vercel jobs remain one hour later as fallbacks; an already-claimed job is never run twice. A failed claimed job is not retried automatically, especially not Luna. The existing SEC and AI ledgers continue to enforce their original limits.

Backend: apply `drizzle/research_workflow_coordination.sql` using the existing private report schema before deploying main. `GET /api/studio/workflow` checks scoped report-token readiness without processing any stock or AI call. `POST` accepts only version 1 allowlisted commands, requires an existing valid report credential, and consumes the shared claim before heavy work. Calls from the public gateway to this processor path are blocked.

Cloudflare: deploy only the `cloudflare-migration` branch. Its timer runs every 15 minutes but only calls the backend when a job is due. `RADAR_WORKFLOW_ENABLED=true` plus the existing encrypted `RADAR_STUDIO_REPORT_TOKEN` enables scheduling. Each due slot checks authenticated backend readiness, so it will not execute a job against an older Vercel deployment. `GET /workflowz` exposes only non-secret configuration, not job completion or a readiness guarantee. Vercel reads the fixed Cloudflare policy for fallback jobs; if the coordinator is unavailable or its policy is invalid, the existing safe defaults apply.

## Supported controls (UTC)

| Job | Default Cloudflare | Vercel fallback |
| --- | --- | --- |
| Market-wide price discovery | 06:00 | 07:00 |
| Daily report | 07:00 | 08:00 |
| SEC financial issuer screening | 08:00 | 09:00 |
| Daily report notification | 09:00 | 10:00 |
| Luna material-news/evidence review | 13:00 | 14:00 |

Add three hours for Nairobi time. Cloudflare policy (`RADAR_WORKFLOW_POLICY`) can adjust each job's enable flag and time (15-minute slots from 05:00 UTC, before that job's fallback hour), issuer batch (1–100), Luna top-N scope (1–15), and focus (`news-first` or `evidence-only`). All enabled jobs must have distinct times. Invalid configurations are rejected, not silently accepted. Set `RADAR_WORKFLOW_ENABLED=false` to hand coordination back to native Vercel defaults.

Example policy:
```json
{"version":1,"jobs":{"discovery":{"enabled":true,"at":"06:00"},"report":{"enabled":true,"at":"07:00"},"issuer":{"enabled":true,"at":"08:00"},"push":{"enabled":true,"at":"09:00"},"luna":{"enabled":true,"at":"13:00"}},"issuerBatch":100,"lunaTop":15,"lunaFocus":"news-first"}
```

Policy changes require only a Cloudflare configuration/version update, not a Vercel build. New algorithms or new processing capabilities still require a Vercel release. No new subscriptions, credentials, model calls for health checks, or increased API/AI caps. Git automatic deployments are restricted to main on Vercel, and Cloudflare-only branch changes are disabled on Vercel. No paid-plan upgrade is required.

## Issuer schedule adjustment (2026-11-30)

Issuer scheduling is the only changed job. Its old UTC `at` field remains
accepted for compatibility but the actual primary schedule is every 30
minutes of the US regular session. `issuerBatch` is capped at 20 even for
older saved policies. Vercel has one daily 15:00 UTC fallback within the
regular US session; both use the same private SQL slot claim. The authenticated
readiness response advertises `issuerSlots: true` so new edge versions cannot
send the slot command to an older backend. All other job schedules and daily
claims remain unchanged. See MARKET_WIDE_RESEARCH.md for capacity and reuse.
