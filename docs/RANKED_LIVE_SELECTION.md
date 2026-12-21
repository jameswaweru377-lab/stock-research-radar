# Ranked live selection policy

The monthly Companies ranking orders the unrounded composite, breaking exact score
ties by ticker, then applies the existing 10-month average preference and $2B
listing threshold. The percentile on screen remains a whole number; matching
display scores are not necessarily ties. Strong and Rising likewise uses the
full composite order and rounds only the displayed score.

The published Companies snapshot separates `selectedTop` (at most 20 names)
from `order` (the complete $2B+ browse order). No more than three names per
known French industry group enter the top selection. A row without a usable
industry cannot enter the selection, but it can still be browsed if otherwise
ranked. Overflow stays in browse order, even when the selection falls short of
20. The prior month's selection shown for comparison is recomputed under the
same policy, using that month's data; it does not rewrite past portfolios.

At the next new monthly ranking, the live paper portfolio checks existing
holdings in rank order inside the top 40 first, then refills in list order,
never exceeding three names per known industry. Unknown industry names are
ineligible. A vacant slot is 5% in uninvested cash (zero return); the other
positions are not scaled up. The new method begins at the first eligible
rebalance (or initial basket) and records its start date. Closed legacy periods
and an already-open same-date basket are not rewritten. Existing paper pricing
dates and the legacy cost approximation are unchanged. The capped method
uses the ranking-date close, which can precede publication. It
requires exact dated marks from a single split-adjusted series per holding and
SPY comparison (rather than mixing previously cached and current closes): if any held stock lacks a valid start or end close,
its period return is unavailable, not flat. Since-start portfolio and SPY
results are withheld when either series lacks a matched period; missing current
marks do not change archived legacy values. These figures are not
the separate prospective, publication-aware evaluator. Frozen backtests and
historical performance claims retain their original rules.

After deployment, the existing **EWOM monthly quality rank and forward check**
workflow normally publishes the new fields on the third day of the month
(07:23 UTC). Use that normal run rather than manually republishing an old
month to its existing history key. Legacy snapshots remain browsable; the
paper tracker can update an existing basket from matching session prices but
does not open or roll a basket from a legacy snapshot. The Strong and Rising
ordering updates after the next scheduled momentum snapshot is built.

## What the practice portfolio card means (audit, 21 Dec 2026)

The card shows **recorded holdings**, not the current Top selection. The two differ by design (top-40
retention; a same-date re-publish does not rewrite a basket). Baskets recorded from this change keep the
ranking file that set them (`current.source`: data date, build time, code); older baskets say that it was not
recorded. These close-to-close figures are a retrospective comparison, not executable or forward results.
SPY is shown without costs.

## Publication-aware record

`quant/ewom_publish.py` writes an immutable copy (`ewom/versions/<data date>/<sha256>.json`), then the history
and latest pointers, reads latest back, and only then writes `ewom/published/<sha256>.json`. A failed or partial
run leaves no receipt. A retry keeps the first receipt. The worker keeps `ewom/published-track-v1.json`: same
holding rule and costs, entry at the first NYSE regular open strictly after the receipt time, split-adjusted SIP
bars, returns withheld if any open or mark is missing. SPY is gross; no approved method charges it here.
`publishedAt` is when the publisher verified the R2 object, not when a reader saw the page (the worker refreshes
on its own schedule). Earlier rankings have no receipt and none is created for them.
