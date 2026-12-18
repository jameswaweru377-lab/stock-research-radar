/** Results of our pre-registered tests, copied from docs/*_PREREGISTRATION.md. Each test was run once on fixed
 * rules; nothing here is a prediction. Update this file (and the docs) only when a new result is recorded. */
export type Verdict = "supported" | "weak" | "none" | "fell-back" | "queued";
export type TrackRecordRow = { name: string; question: string; result: string; verdict: Verdict; sure: string; usedOnSite: string; next: string };

export const trackRecordUpdated = "18 Dec 2026";

export const verdictLabels: Record<Verdict, string> = {
  supported: "Supported",
  weak: "Weak or unproven",
  none: "No edge found",
  "fell-back": "Worked the other way",
  queued: "No result yet",
};

export const trackRecord: TrackRecordRow[] = [
  { name: "Ranked, quality score", question: "Do stocks that score well on profit and share issuance beat others the next month?",
    result: "2022–2025: ranking better than chance (t 3.14); top 10% ahead of bottom 10% by about 1% a month, not yet certain. Since Dec 2025 (11 months) the Ranked score has not yet shown the same better-than-chance ranking (t 0.6), so this is not yet confirmed on unseen months.",
    verdict: "supported", sure: "Yes for 2022–2025; not yet confirmed since Dec 2025 (t 0.6)", usedOnSite: "Ranked (monthly)",
    next: "3 Jan 2027, then the 3rd of every month." },
  { name: "Ranked list vs the average stock", question: "Does the Ranked top 10% beat the average stock, before costs?",
    result: "2022–2025: ahead of the average stock by 0.75% a month (t 3.46, before costs). Since Dec 2025 (11 months): ahead by 1.36% a month, but only borderline sure (t 1.7, before costs).",
    verdict: "weak", sure: "Close: t 3.46 in 2022–2025, t 1.7 since Dec 2025 (before costs)", usedOnSite: "Ranked",
    next: "3 Jan 2027, then monthly. If the 1.36% a month holds, about 4 more months could take t past 2 (our estimate, not a promise)." },
  { name: "Ranked list vs SPY, after costs", question: "Does the Ranked top 20 beat SPY after trading costs?",
    result: "With the buffer way of holding it beat SPY after costs in 2022–2025 (+69% vs +52%) and since Dec 2025 (+24% vs +8%), about +0.38% and +1.29% a month, but it lagged SPY in 2017–2021 (+98% vs +127%).",
    verdict: "weak", sure: "Not yet: t 0.8 in 2022–2025, t 0.9 since Dec 2025 (after costs)", usedOnSite: "Ranked, with the buffer way of holding",
    next: "3 Jan 2027, then monthly. At this size of edge it would take years of new months to be sure." },
  { name: "Momentum leaders", question: "Do steadily rising stocks keep rising?",
    result: "2022–2025: top 20 ahead of the average stock by 1.34% a month, only just above zero. Since Dec 2025 the top 20 lost money (−6.7%). After costs: no proven edge.",
    verdict: "none", sure: "No", usedOnSite: "Momentum, shown as a watch list only", next: "None scheduled." },
  { name: "Switching off in weak markets", question: "Does stepping aside when the S&P 500 is under its 200-day average help?",
    result: "No. It did not help Momentum, and it hurt Ranked.", verdict: "none", sure: "Tested once, clear", usedOnSite: "Not used", next: "None scheduled." },
  { name: "Chart BUY / SELL marks", question: "Do the liquidity marks on the chart show a good time to buy or sell?",
    result: "No. About 0% before costs (about −0.5% after costs), 160,000+ marks, 2022–2026.", verdict: "none", sure: "High: no edge shown, 160,000+ marks", usedOnSite: "Shown as descriptions, not signals", next: "None scheduled." },
  { name: "Sell after bad results", question: "Should you sell a Ranked stock when it drops 10% on results day?",
    result: "No. Selling did worse than just holding to month-end: on average 3.0% less per sale in 2022–2025 (15 sales) and 1.0% less since Dec 2025 (8 sales).",
    verdict: "none", sure: "Low: only 15 and 8 sales, and the rule failed its bar", usedOnSite: "Not used", next: "None scheduled." },
  { name: "Small-stock jumps", question: "After a small stock jumps 20%+ in a day, does it keep going?",
    result: "No, it falls back. Next day −1.8% against similar stocks, 20 days later −8.7% (2022–2025); the same in 2026. The bigger the jump, the bigger the fall.",
    verdict: "fell-back", sure: "High: repeated in all three periods", usedOnSite: "Warning on Movers", next: "None scheduled." },
  { name: "Insider cluster buys", question: "When three or more insiders buy their own company's shares within 30 days, does the stock beat the average stock?",
    result: "Rule written down on 18 Dec 2026 in docs/INSIDER_CLUSTER_BUYS_PREREGISTRATION.md. Test code is in place and scheduled; no run has finished yet, so there is no result.",
    verdict: "queued", sure: "None yet", usedOnSite: "Not used", next: "First scheduled run, then monthly." },
  { name: "After a big good results day", question: "After a $2B+ company jumps 10% or more on results day, does it keep beating SPY for the next 20 trading days?",
    result: "Rule written down on 18 Dec 2026 in docs/POST_EARNINGS_DRIFT_PREREGISTRATION.md. Test code is in place and scheduled; no run has finished yet, so there is no result.",
    verdict: "queued", sure: "None yet", usedOnSite: "Not used", next: "First scheduled run, then monthly." },
  { name: "New 52-week highs", question: "Do $2B+ stocks that close at a new 52-week high beat the average stock over the next 20 trading days?",
    result: "Rule written down on 18 Dec 2026 in docs/NEW_52_WEEK_HIGHS_PREREGISTRATION.md. Test code is in place and scheduled; no run has finished yet, so there is no result.",
    verdict: "queued", sure: "None yet", usedOnSite: "Not used", next: "First scheduled run (Sunday), then weekly." },
  { name: "Ranked in calm and stressed markets", question: "Does the Ranked top 10% beat the average stock in both calm and stressed markets?",
    result: "Rule written down on 18 Dec 2026 in docs/RANKED_CALM_VS_STRESSED_PREREGISTRATION.md. Test code is in place and scheduled; no run has finished yet, so there is no result.",
    verdict: "queued", sure: "None yet", usedOnSite: "Not used", next: "First scheduled run, then monthly." },
];

export const trackRecordNotes = [
  "None of these is a prediction. They describe what a fixed rule did in the past on real US data, including delisted companies.",
  "Each test was written down before it was run and run once. A failure stays recorded as a failure.",
  "The months since December 2025 are the real test, because the rules were fixed before those months happened. There are only 11 of them so far.",
  "Most tests re-run on a schedule (weekly or monthly) on newly arrived data. The rules never change between runs, so each run adds evidence instead of tuning. The numbers on this page are still copied in by hand after a run.",
];
