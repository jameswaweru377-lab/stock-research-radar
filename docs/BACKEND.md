# Optional research API (FastAPI)

The research website is usable without this service. The Python engine also works offline. This API is a private, authenticated entry point for the historical walk-forward engine, intended for server-to-server requests only. No brokerage integration, live execution, database writes, market-data downloads, background jobs, or monetary transactions exist in the service. It accepts user-authorized daily USD history only and returns a hypothetical research report.

## Local setup and verification

Use Python 3.12 (3.11 or newer is required), and a dedicated virtual environment.

```sh
python -m venv .venv
source .venv/bin/activate
python -m pip install -r backend-requirements.txt
python -m unittest quant.test_api -v
# Generate a private random token using a cryptographic random-number generator.
# Store it in your shell/hosting secret manager; never commit or put it in browser code.
# Set RADAR_RESEARCH_API_TOKEN to that token.
python -m uvicorn quant.api:app --host 127.0.0.1 --port 8000 --workers 1 --no-access-log
```

`GET /health` is public, returns only mode/availability, and disables caching. `POST /v1/research/walk-forward` is enabled only when `RADAR_RESEARCH_API_TOKEN` contains a 32–256-character printable ASCII token with no whitespace. Authenticate with `Authorization: Bearer <private-token>`. Do not pass secrets in URLs or request bodies. Missing configuration returns 503; unauthenticated calls return 401. Do not expose the token to browsers or Next.js `NEXT_PUBLIC_*` variables. Public docs/OpenAPI and CORS are disabled. Use HTTPS for any remote request.

POST `Content-Type: application/json` with these fields:

| Field | Meaning |
|---|---|
| `csv_text` | Header fields `symbol,date,open,high,low,close,volume` (any order), and complete paired rows of a selected asset and benchmark |
| `asset`, `benchmark` | Exact two distinct ticker identifiers in the CSV |
| `source` | User-declared source, as authorized for research |
| `retrieved_at` | ISO 8601 timestamp with timezone, after latest observation |
| `adjustment_method` | `split_adjusted_ohlcv` for historical observations; `synthetic_no_corporate_actions` for synthetic input |
| `kind` | `historical` or `synthetic` (default historical, never silently demo) |
| `authorized` | Must be JSON `true`, attesting rights to supply data |
| `confirm_research_only` | Must be JSON `true`, approving the hypothetical research computation |
| `membership_text` | Optional point-in-time evidence CSV; still does not verify complete universe coverage |

Example request structure (not valid market data and insufficient for a backtest):

```json
{
  "csv_text": "symbol,date,open,high,low,close,volume\nSYN_ASSET,2024-01-02,10,11,9,10.5,100000\nSYN_BENCH,2024-01-02,20,21,19,20.5,100000\n",
  "asset": "SYN_ASSET",
  "benchmark": "SYN_BENCH",
  "source": "invented test illustration",
  "retrieved_at": "2024-01-03T00:00:00Z",
  "adjustment_method": "synthetic_no_corporate_actions",
  "kind": "synthetic",
  "authorized": true,
  "confirm_research_only": true
}
```

The API uses the engine's fixed default walk-forward configuration (252 training sessions, 63 test sessions, at least three complete folds) and returns both the resulting report with provenance, costs, risk limits, evaluation and known bias limitations, and a `liveExecution: false` flag. Insufficient, malformed, misaligned or unauthorized inputs fail closed with a generic 422 response; detailed offline validation is available through the CLI. No data is saved or uploaded to another provider by the service; only the caller receives the report. A correctly formatted CSV is not proof of data license, accuracy, or unbiased sample selection.

Capacity safeguards: 512 KiB total request body, at most 2,400 OHLCV rows including asset and benchmark (one row per symbol per session, excluding headers), 500 membership rows, bounded numeric literals, 10-second body-read deadline, one in-flight research request per process, no compressed requests, response caching disabled. These bounds do not substitute for authentication, ingress rate limits, host-level request limits, or budget enforcement. The service does not log request bodies or secrets; configure hosting/proxies not to capture them. Test the service privately before enabling a website integration. Any future website upload must state clearly that data would leave the browser and require user consent.

## Hosting (not enabled by this change)

An existing Python API service may use the following start command after the owner confirms free-tier capacity and configuration:

```sh
python -m uvicorn quant.api:app --host 0.0.0.0 --port "$PORT" --workers 1 --no-access-log
```

Install using `python -m pip install -r backend-requirements.txt` and set `RADAR_RESEARCH_API_TOKEN` only in the server's secret settings. Provide `/health` as the health check. Do not add paid capacity, a card, or a trial. No deployment has been performed or implied. Do not expose the research endpoint until the operator has configured appropriate private access or HTTPS authentication, ingress rate limits, no-body logging, and verified actual free-tier budgets.
