# Releases

The site runs on Cloudflare Workers (`stock-research-radar`): pages, scheduled jobs and storage (R2). The
database is Supabase. The old Vercel project no longer serves the site; the code keeps it only as a fallback
for scheduled jobs when the Worker's self-reference is missing.

1. Work on a branch and open a pull request.
2. Wait for the checks to pass. Review database migrations and new settings.
3. Merging to `main` deploys the live site through Cloudflare Workers Builds.
4. Apply any database migration and add any new setting before merging the code that needs it.
5. If a release is bad, see `IF_THE_SITE_BREAKS.md` (rollback), then fix forward.

No new spend: the existing Cloudflare Workers Paid plan and the already approved Luna allowance are the only exceptions. Keep other services on their approved free tiers. Never put secrets in the repository or in public files.

Before a refactor, review the [feature preservation baseline](REFACTOR_BASELINE.md). For a production merge, require successful mandatory checks on the exact PR head and owner authorization; do not bypass existing safeguards.
