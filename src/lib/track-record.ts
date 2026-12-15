/** Results of our pre-registered tests, copied from docs/*_PREREGISTRATION.md. Each test was run once on fixed
 * rules; nothing here is a prediction. Update this file (and the docs) only when a new result is recorded. */
export type Verdict = "supported" | "weak" | "none" | "fell-back";
export type TrackRecordRow = { name: string; question: string; result: string; verdict: Verdict; sure: string; usedOnSite: string };

export const trackRecordUpdated = "15 Dec 2026";

export const verdictLabels: Record<Verdict, string> = {
  supported: "Supported",
  weak: "Weak or unproven",
  none: "No edge found",
  "fell-back": "Worked the other way",
};

export const trackRecord: TrackRecordRow[] = [
  { name: "Ranked, quality score", question: "Do stocks that score well on profit and share issuance beat others the next month?",
    result: "2022–2025: ranking better than chance (t 3.14); top 10% ahead of bottom 10% by about 1% a month, not yet certain.",
    verdict: "supported", sure: "Yes for 2022–2025", usedOnSite: "Ranked (monthly)" },
  { name: "Ranked, the list on the site", question: "Does the top 20 beat the average stock, and SPY after costs?",
    result: "2022–2025: top 10% ahead of the average stock by 0.75% a month (t 3.46). Since Dec 2025 (11 months): ahead by 1.36% a month, but only borderline sure (t 1.7). After costs it beat SPY (+69% vs +52%, then +24% vs +8%) but lagged it in 2017–2021.",
    verdict: "weak", sure: "Not yet (t 0.8–0.9 after costs)", usedOnSite: "Ranked, with the buffer way of holding" },
  { name: "Momentum leaders", question: "Do steadily rising stocks keep rising?",
    result: "2022–2025: top 20 ahead of the average stock by 1.34% a month, only just above zero. Since Dec 2025 the top 20 lost money (−6.7%). After costs: no proven edge.",
    verdict: "none", sure: "No", usedOnSite: "Momentum, shown as a watch list only" },
  { name: "Switching off in weak markets", question: "Does stepping aside when the S&P 500 is under its 200-day average help?",
    result: "No. It did not help Momentum, and it hurt Ranked.", verdict: "none", sure: "Tested once, clear", usedOnSite: "Not used" },
  { name: "Chart BUY / SELL marks", question: "Do the liquidity marks on the chart show a good time to buy or sell?",
    result: "No. About 0% before costs (about −0.5% after costs), 160,000+ marks, 2022–2026.", verdict: "none", sure: "Yes, clear", usedOnSite: "Shown as descriptions, not signals" },
  { name: "Sell after bad results", question: "Should you sell a Ranked stock when it drops 10% on results day?",
    result: "No. Selling made no better outcomes (2022–2025 −3.0% per sale; since −1.0%).", verdict: "none", sure: "Yes, failed", usedOnSite: "Not used" },
  { name: "Small-stock jumps", question: "After a small stock jumps 20%+ in a day, does it keep going?",
    result: "No, it falls back. Next day −1.8% against similar stocks, 20 days later −8.7% (2022–2025); the same in 2026. The bigger the jump, the bigger the fall.",
    verdict: "fell-back", sure: "Yes, repeated in all three periods", usedOnSite: "Warning on Movers" },
];

export const trackRecordNotes = [
  "None of these is a prediction. They describe what a fixed rule did in the past on real US data, including delisted companies.",
  "Each test was written down before it was run and run once. A failure stays recorded as a failure.",
  "The months since December 2025 are the real test, because the rules were fixed before those months happened. There are only 11 of them so far.",
  "The Ranked list is checked again on the 3rd of every month. This page is updated when a new result is recorded.",
];
