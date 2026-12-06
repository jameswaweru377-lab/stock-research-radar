# Execution ledger: Stock Research Radar UI polish

**Plan:** [2026-12-06-stock-radar-ui-polish.md](./2026-12-06-stock-radar-ui-polish.md)

## Execution context

- Execution method: native implementation through the GitHub repository tools. No local repository shell or worktree is available in this session.
- Isolation: feature branch `ui/market-chart-polish-2026-12-06`, draft PR #171.
- Production policy: no merge, Cloudflare setting changes, secret changes, or deployment without owner approval.
- Browser inspection: Chrome shows the existing production header and Overview status strip. A separate portfolio tab returned Cloudflare Worker error 1102, which remains outside this UI-only branch.

## Rulings

1. Keep the current automatic Overview refresh schedule, remove only the manual research refresh/status strip. Preserve the separate portfolio refresh control.
2. Keep the Movers window cache on its existing five-minute slot. Do not add interval-specific polling.
3. Use one-minute Alpaca bars for all requested lookbacks. Batch 75 symbols, with at most 121 bars per symbol (9,075 points), under Alpaca's 10,000-point response-page limit. Follow `next_page_token` only if returned.
4. Keep 1m and 2m columns visible when the market is closed or a baseline is missing. Render unavailable values as dashes, never inferred returns.
5. Move stock chart feature toggles below the instrument quote header. Keep the risk panel in the right column and let collapse reclaim chart width. Share feature toggles with crypto charts so the analysis component retains consistent behavior.
6. Use icon-only US and Bitcoin market tabs with screen-reader labels. Keep session action links supplied by the Markets page.

## Progress

- [x] Task 1 implementation: header, Overview and market identity.
- [x] Task 2 implementation: Movers filters, 1m/2m windows, risk indicators and request batching.
- [x] Task 3 implementation: chart toolbar, collapsible risk panel, drawing visibility and candle spacing.
- [ ] Task 4 verification: latest GitHub Actions run is still in progress. Complete lint, Vitest, Next.js build and Python unit tests before marking done.

## Review focus

- Closed-market windows remain blank.
- Missing minute baselines affect only their own interval.
- Mobile controls retain 44px touch targets.
- Price-only 15-second stock charts omit technical controls and the risk panel.
- No new polling loop or per-interval fetch was introduced.

## Next action

Review the latest CI run, fix any failures, update plan checkboxes, then request owner review. Do not merge or deploy.
