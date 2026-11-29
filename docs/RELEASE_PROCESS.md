# Controlled production releases

Vercel is the processing backend and production fallback. Cloudflare is the public gateway, lightweight scheduler and progressive frontend. Keep existing authentication, daily AI limits and job schedules unchanged.

## Release policy

- GitHub pull requests and CI remain the normal development path. Git-triggered Vercel deployments are disabled, including main, so small changes do not consume the deployment quota.
- Batch related changes on main. Review the diff, database migrations and required environment variables. Wait for CI to pass on the selected exact commit. Do not deploy every merge.
- In the Vercel project, use Deployments > Create Deployment, select the production environment and the tested main commit, and create one deployment. An authorized API/CLI production deploy against the same commit is also acceptable.
- Verify the deployment reports Ready, the production alias serves that commit, authentication remains intact, and read-only health checks work on Vercel and Cloudflare. Do not run an AI request during routine verification.
- If Vercel reports a deployment/build rate limit, leave the last working production alias in place. Do not repeatedly retry or promote older builds in place of the selected release.
- If a release fails verification, roll back to the last known good production deployment, then fix forward through CI.

Cloudflare's separate cloudflare-migration branch has its own Workers build and deploy. Review edge changes independently and retain the Vercel origin for authenticated pages, financial calculations, provider requests and AI. Never move secrets into public assets or bypass owner authentication. No paid plan or additional AI calls are required by this release policy.
