# Completed-session symbol index rollout

This change is intentionally separate from the Markets styling PR #178 and the overview consumer.

The main snapshot format still serves regular pages and search unchanged. Publication adds 256 precomputed symbol shards, bounded top-volume sector groups, and a versioned exact-symbol response. A lookup reads only the index and the requested shard(s); an overview peer lookup adds one small sector range. The full catalog is never decompressed by a symbol read. Existing Market search/history paths are unchanged.

A scheduled or authenticated refresh upgrades the existing same-session v1 snapshot in place using an ETag-conditional atomic write, preserving the same snapshot date, generation, quotes, coverage and page rows. No new Alpaca calls are needed for that upgrade; normal future generations retain the index.

Rollout order:
1. Review and merge the index infrastructure PR, which triggers the existing `Deploy market listings snapshot` workflow.
2. Confirm its bootstrap verification reports `lookupVersion:2`, `quoteParity:true` and a peer count, in addition to the existing page/search health checks. If the workflow fails, do not merge the overview consumer.
3. Review and merge the separate overview consumer PR. It reads the exact published SIP row for SSR and batched display quotes, and sends one-symbol history/SEC association requests.
4. Verify the production NVDA overview, the chart header, Markets, key stats, range returns and same-sector links. No live prices are fabricated if a provider or SEC association is missing.

The existing free-tier services and auth are retained. This draft does not trigger a deployment or refresh.
