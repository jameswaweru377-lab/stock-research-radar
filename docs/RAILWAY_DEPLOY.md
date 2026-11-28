# Optional Railway backend deployment

Status: deploy-ready source only. This change does not connect a Git repository, start a service, create a domain, alter variables, or spend credits. The Next.js website and offline Python research engine remain usable independently.

## No-spend boundary

Railway's [Free plan](https://docs.railway.com/pricing/free-plan) currently has a $0 subscription fee, $1 in monthly usage, and idle sleeping. Services stop when the included usage is exhausted. The introductory 30-day Trial is a separate allowance. Use only a verified **Free** workspace with remaining included capacity, no active trial, no payment card, no plan upgrade, and no charge. If the plan or remaining usage is unclear, leave the service undeployed and run the Python API locally instead. Do not enable cron, databases, paid capacity, always-on compute, backups, or additional replicas. Check current [pricing](https://docs.railway.com/pricing) and workspace settings before deployment, as plans can change.

The existing Stock Research Radar project has a service named `Python API`; inspection confirmed no source, deployment, volume, staged changes, or domain at the time of this change. Do not alter any other project. The deployment configuration should apply only to that Python service, not Vercel or the website. Railway's current [configuration documentation](https://docs.railway.com/config-as-code/reference) marks legacy `railway.json` deprecated. Accordingly, the repository does not add a legacy Railway config file.

## Local container (optional)

A Docker daemon is optional. Build only the narrowly whitelisted backend context:

```sh
docker build -f Dockerfile.backend -t stock-research-radar-backend .
docker run --rm -p 127.0.0.1:8000:8000 stock-research-radar-backend
curl http://127.0.0.1:8000/health
```

The container runs as a dedicated non-root user, with one worker, bounded server concurrency, no access log, and no live financial capabilities. The Docker healthcheck checks the local `/health` response, including research-only mode and disabled live execution. It does not need any credentials. An unset research API token deliberately leaves the backtesting endpoint closed (503). The package version pins and direct local Python runtime are covered by the API tests; the container itself must be built and tested in a Docker-enabled environment before a hosting release.

## Configure existing service (only after the no-spend check)

- Source: this repository and a specifically reviewed commit on the latest feature branch. No auto-deploy of unrelated branches. Preserve main production.
- Repository root as source root. Select Dockerfile build with `Dockerfile.backend`; confirm current Dockerfile path and build settings in the deployment dashboard.
- Use the image's built-in start command. Railway supplies `PORT`; the default local port is `8000`.
- Healthcheck: `/health` with a 60-second startup timeout; allow one replica and Free plan sleep. No scheduled job, persistent volume, or external provider connection.
- No backend secret is needed for health. For real historical evaluation, the operator must configure a strong private `RADAR_RESEARCH_API_TOKEN` in server secret settings and restrict access as described in `docs/BACKEND.md`. Do not expose the authenticated research endpoint without an access/rate-limiting review. No Supabase credential, market data key, or brokerage credential is needed by this backend.
- Prefer private service access. A generated `*.up.railway.app` HTTPS domain is optional, not required merely to test within Railway. Never provision a paid/custom domain. For a public domain, confirm free capacity and appropriate access controls first. Check the reported health and disabled live execution; an unconfigured evaluation is healthy but deliberately unavailable for backtests.

## Optional Vercel health probe

The website can explicitly check the backend when a safe, authorized Railway HTTPS domain exists. Configure `RADAR_BACKEND_ORIGIN` as a **server-only** environment variable holding exactly the generated baseline HTTPS origin, e.g. `https://<service-label>.up.railway.app` (replace the placeholder with the verified actual domain). Do not configure a local IP, user-supplied URL, credentials, ports, query, arbitrary path, or custom host. Leave blank while disabled. The route `GET /api/research/backend-health` makes a 4-second bounded `GET /health` probe. The URL is never read from the request; only configured Railway-generated HTTPS origins are accepted, redirects are disallowed, no credentials are sent, and only validated research-only health fields are returned. It does not cache or disclose the backend hostname. An absent or invalid environment variable has an explicit `not_configured` status. No automatic polling, uploads, scheduler, or online backtest UI is wired up. Keep this route disabled on unprotected deployments to avoid untrusted requests waking the service or consuming quota. A basic health check is not proof of reliable market data or permission to trade.
