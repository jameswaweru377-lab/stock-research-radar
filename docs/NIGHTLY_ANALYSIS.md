# Daily public research and offline nightly review

## Automated public US session research report

The Reports page checks for the latest archive. If storage is unavailable or empty, it automatically generates a read-only summary from the studio snapshot. The Nightly page also displays the archive and allows on-demand refresh. No company selection or benchmark choice is required. This feature is intentionally separate from private paper-portfolio review below. It does not evaluate paper fills, change strategy parameters or authorize trades.

The server stores only a versioned, compact summary: session date, generated and retrieved timestamps, SPY price-return/regime status, aggregate public-profile coverage and material-news count. No headline/body, raw history, user data, private list or raw quote is stored. Evidence may be partial. An empty archive is not a successful run. A news count of zero is not proof no events happened.

**Scheduler activation is an optional owner deployment step, not implied by these files.** `GET /api/studio/cron` fails closed unless there is a strong server-only `CRON_SECRET` (32–200 URL-safe characters) and a configured restricted report store. The job first checks the prior New York calendar day and storage, then at most one bounded studio snapshot if needed. It archives only when valid split-adjusted SPY IEX history confirms an observation on exactly that preceding weekday, after the session has ended. Holiday or missing, stale or non-new benchmark data produces a skip rather than inventing a report. A Saturday UTC job can archive Friday's session; Sunday and Monday UTC morning jobs skip weekend targets. An existing archive prevents repeat provider calls.

To prepare an owner-approved no-cost deployment:

1. Review and apply `drizzle/0005_studio_daily_reports.sql` in the existing Supabase project's owner SQL editor. Keep `radar_studio_private` out of exposed PostgREST schemas. The only callable public API functions use the restricted token, and no direct table access is granted.
2. Generate two independent random secrets locally, one 32-byte hexadecimal token for `RADAR_STUDIO_REPORT_TOKEN` and one strong URL-safe `CRON_SECRET`. Do not paste raw values into chat, commit, logs, or browser code. Compute the SHA-256 hex digest of the report token's **literal hexadecimal text** (without a trailing newline). The owner inserts only that digest with the following SQL, replacing the placeholder locally:

   ```sql
   INSERT INTO radar_studio_private.config (singleton, token_digest)
   VALUES (TRUE, '<64 lowercase hex SHA-256 digest>')
   ON CONFLICT (singleton) DO UPDATE SET token_digest = EXCLUDED.token_digest;
   ```

3. Set the existing server-only `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY` plus `RADAR_STUDIO_REPORT_TOKEN`, `CRON_SECRET`, and `RADAR_STUDIO_REPORT_ENABLED=true` in the intended production environment. Never use a privileged service-role key. Do not enable storage until the migration and digest are present. Rotate each secret independently.
4. Verify that anonymous raw-table access and RPC requests with missing/incorrect tokens fail, authorized read returns an empty archive initially, unauthorized cron requests return 401, and an authenticated cron test during the intended time window has an honest status. Keep authorization secrets out of command histories and logs.
5. If the owner verifies current hosting quotas and grants schedule activation, the candidate schedule is one daily UTC run at `0 7 * * *` on `/api/studio/cron`. This is after New York midnight year-round; Vercel can run within the configured hour. No scheduler is activated by this migration. An authenticated successful archive is the only indication of a stored report, not proof that scheduling or market-data entitlement is always working. Each session is immutable and storage keeps the latest 40 sessions. The implementation does not backfill missed sessions or substitute a guessed holiday calendar.

## Private offline nightly review

This is a private, research-only workflow. It uses only explicitly authorized local JSON and an optional walk-forward diagnostic. It does not fetch market prices, sign in to providers, execute orders, propose buys or sells, choose new parameters, or activate a scheduler. Browser reports are user-supplied and structurally validated, **not independently authenticated**.

## Generate a review manually

Use Python 3.10+ with the standard library and system IANA zoneinfo data. Obtain official NYSE session/calendar evidence from a permitted source (for example, the exchange's published trading hours and holiday/early-close notices) and prepare an explicit calendar file. Independently check all dates, exceptional closures, dates of revisions and licensing before use. This project does not include a verified current calendar or infer open sessions from weekdays.

Store private inputs under the ignored `research-inputs/` directory and outputs under `research-output/`. Never commit private paper activity, provider exports, credentials or reports. Substitute actual file paths, authorized data, target date and retrieval/review times:

```sh
python -m quant.nightly --help
python -m unittest quant.test_nightly -v
python -m quant.nightly \
  --calendar research-inputs/NYSE_CALENDAR.json \
  --evidence research-inputs/SESSION_EVIDENCE.json \
  --strategy-report research-output/APPROVED_WALK_FORWARD.json \
  --session YYYY-MM-DD --reviewed-at ACTUAL_ISO_TIMESTAMP_WITH_ZONE \
  --authorized --output-dir research-output/nightly
```

`--authorized` attests lawful use for all inputs before any are read. Calendar, evidence and strategy file arguments are optional so missing inputs produce an explicit report, not invented observations. Target date and review instant must be explicit for reproducibility. Input files are bounded to 10 MiB. A failed or missed review writes an audit artifact and exits status 2; argument errors also exit nonzero. A partial, complete, skipped or not-due review exits 0. This does not indicate profitability or evidence verification.

Output name is `nightly-YYYY-MM-DD-<report ID>.json`. Reports use SHA-256 of canonical JSON inputs and normalized report contents (excluding the review instant itself from the report identity). Republishing the same conclusions, inputs and timing state returns the same immutable artifact and preserves the first actual review timestamp. A changed source, state or evidence creates a distinct revision. Existing files are never overwritten. A temporary private file is flushed and atomically linked to the destination. Treat the digest as reproducibility metadata, not a signature or proof of rights.

Open **Nightly review** in the web app, select the generated JSON (up to 1.5 MB), attest lawful use and import. The report is validated, sanitized and saved only in localStorage. The file is not uploaded. Importing a different file replaces the currently displayed local report, not the original offline audit artifacts. The browser cannot discover or verify offline runs or missing schedule history.

## Input contract

### Calendar

UTF-8 JSON object:

- `schema_version: 1`, `exchange: "NYSE"`, `timezone: "America/New_York"`
- `source`: actual calendar/notice identifier; `retrieved_at`: actual ISO instant with timezone
- `coverage_start`, `coverage_end`: inclusive dates in YYYY-MM-DD
- `days`: one contiguous, ordered entry per calendar date including closures. Up to 3,700 dates.
  - Open: `{"date":"<date>","status":"open","open":"<HH:MM>","close":"<HH:MM>"}` in New York local time.
  - Closed: `{"date":"<date>","status":"closed","reason":"<published reason>"}`.

Coverage must include the target and, for comparisons, the previous completed open session. Every holiday, weekend, special closure and shortened session requires an explicit entry. Zoneinfo converts the supplied local exchange hours to UTC using the date's daylight-saving rule. Missing dates, unknown calendar coverage, invalid timestamps and ambiguous local clocks fail closed. The source/retrieval attestation is recorded but the source is not authenticated by code.

### Session evidence (optional)

UTF-8 JSON with `schema_version: 1`, `session: "YYYY-MM-DD"` and optional `benchmark` and `paper` objects. Do not invent values to satisfy fields.

**Benchmark object**

- `source`, `retrieved_at`: actual source identifier and time.
- `symbol`, `currency: "USD"`, `adjustment_method: "split_adjusted_close"`.
- `previous_close` and `session_close`: each `{"value":"<positive decimal string>","as_of":"<ISO close timestamp>"}`.
- The instants must match both actual closes from the supplied calendar. Retrieval must not precede the target close or follow the review time. Benchmark is a split-adjusted **price** return excluding dividends, not necessarily an investable total return.

**Paper object**

- `source`, `retrieved_at`, `kind: "hypothetical"`.
- `opening_equity_cents`: positive integer virtual equity at preceding open session's close; `opening_as_of`: that close instant.
- `closing_equity_cents`: nonnegative integer virtual equity at target close; `closing_as_of`: its close instant.
- `cash_flows_cents: 0`, `fees_included: true` required. If actual hypothetical ledger evidence includes external cash flows or excludes fees, do not supply an incomparable snapshot.
- `fills`: explicit list of up to 2,000 user-supplied hypothetical records with `symbol`, `side` (buy/sell), `quantity` (positive whole shares), `price_cents`, `fee_cents` (nonnegative), `at` (actual hypothetical fill timestamp inside the supplied regular session).
- An explicit empty list may document no supplied fills; missing paper data cannot establish that no fills occurred. Records are checked for dates and arithmetic, not independently verified or reconciled against actual broker transactions. Only manually prepared snapshots with matching timestamps are acceptable; do not backdate browser paper marks merely to force comparison.

Comparison exists only when both sources pass input checks. Paper return uses closing / opening hypothetical equity minus one; benchmark uses its matching close ratio minus one. Fees are already included in paper equity. Difference is arithmetic percentage points, **not** evidence of risk-adjusted advantage or strategy profitability.

### Walk-forward report (optional)

To review an approved strategy rerun, run the existing local command described in [HISTORICAL_RESEARCH.md](./HISTORICAL_RESEARCH.md), with authorized history through this session and the previously approved configuration only. Save its JSON as the strategy report input; it must explicitly have the `historical_walk_forward` version-1 format, unqualified/unverified historical provenance, authorization attestation, USD split-adjusted OHLCV, input as-of date matching this completed session, and actual retrieval time before review. Synthetic, future-dated or promoted results are rejected. The nightly report includes diagnostic fold count, rejection reasons and mechanical outcome. It never changes the strategy, puts new orders on the paper ledger or proves qualification. Regime classification requires separate complete OHLCV evidence; nightly review does not infer a regime from a two-close comparison.

## Review status and timing

- `not_due`: review instant precedes the supplied regular session close. Inputs are not evaluated.
- `skipped`: supplied calendar explicitly says the target is closed; no market or fill comparison runs.
- `complete`: calendar, aligned benchmark, hypothetical paper snapshot and strategy rerun all supplied and structurally admissible, still unverified.
- `partial`: after close on target New York date, one or more evidence inputs are unavailable.
- `missed`: after target New York date, one or more evidence inputs remain unavailable. This represents a late incomplete review, not proof of scheduler activity.
- `failed`: calendar unavailable/invalid or an eligible evidence object failed validation.
- A complete late backfill stays complete and carries `timing: "late"`. For a date never invoked, no report exists; review the supplied calendar and run explicit catch-ups rather than assuming success.

## Optional future scheduling, not enabled

Only after lawful data access, independently verified session calendar revisions, complete inputs, a tested approved strategy configuration, secure private storage, explicit owner authorization and a documented $0 cost assessment, consider running this on an already available local machine (no new paid hosting). Before enabling jobs, check actual machine availability, zoneinfo freshness, cron implementation, resource limits and applicable data-provider quotas. The project does not schedule downloads.

A candidate **manual recipe**, not an installed scheduler entry:

```cron
# ONLY where the installed cron supports CRON_TZ and DST semantics.
CRON_TZ=America/New_York
0 19 * * * /absolute/path/to/owner-approved-local-review.sh
```

The owner-reviewed wrapper would determine target date with `ZoneInfo("America/New_York")`, record actual UTC invocation time, choose exact authorized local evidence files for that target, and call the CLI. A scheduled time at 19:00 New York is intentionally after standard sessions; explicit calendar gating still handles early closes and closed dates. Don't fetch/rerun when the calendar is missing or the supplied session hasn't closed. For an explicitly open and completed session, the wrapper may rerun the already approved historical evaluation using already authorized input data; otherwise pass no strategy report and preserve missing evidence. Check command exit codes and retain the private audit artifacts. Missed invocations require explicit date catch-up. No live orders, automatic strategy changes, subscriptions, messaging, background push, remote scheduler or billed infrastructure are enabled.

## Validation

The tests use synthetic unit fixtures only. They exercise required authorization, calendar completeness, an explicit holiday and early close, correct daylight-saving conversion, unavailable and late evidence states, matched timestamps and comparison arithmetic, hypothetical fills and costs, strategy report restrictions, and immutable idempotency; the browser parser checks consistency again without claiming authenticity.
