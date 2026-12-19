# Releases

The site runs on Cloudflare Workers (`stock-research-radar`): pages, scheduled jobs and storage (R2). The
database is Supabase. The old Vercel project no longer serves the site; the code keeps it only as a fallback
for scheduled jobs when the Worker's self-reference is missing.

1. Work on a branch and open a pull request.
2. Wait for the checks to pass. Review database migrations and new settings.
3. Merging to `main` deploys the live site through Cloudflare Workers Builds.
4. Apply any database migration and add any new setting before merging the code that needs it.
5. If a release is bad, see `IF_THE_SITE_BREAKS.md` (rollback), then fix forward.

No paid plan. Never put secrets in the repository or in public files.
