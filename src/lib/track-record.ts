/** Results of our pre-registered tests, copied from docs/*_PREREGISTRATION.md. Each test was run once on fixed
 * rules; nothing here is a prediction. Update this file (and the docs) only when a new result is recorded. */
import results from "../data/track-results.json";

export type Verdict = "supported" | "weak" | "none" | "fell-back" | "queued";
export type TrackRecordRow = { name: string; question: string; result: string; verdict: Verdict; sure: string; usedOnSite: string; next: string };

export const trackRecordUpdated = "19 Dec 2026";

export const verdictLabels: Record<Verdict, string> = {
  supported: "Supported",
  weak: "Weak or unproven",
  none: "No edge found",
  "fell-back": "Worked the other way",
  queued: "No result yet",
};

const baseRows: TrackRecordRow[] = [
  { name: "Ranked, quality score", question: "Do stocks that score well on profit and share issuance beat others the next month?",
    result: "The first version of the score ranked stocks better than chance in 2022–2025 (t 3.14), but its top 10% was not surely ahead of its bottom 10% (about 1% a month, t 1.73), and in 2017–2021 it was weak (t 1.57). The score on the site now is version 2, built after seeing those results: it showed nothing in 2017–2021 (t 0.4), passed in 2022–2025 (t 2.65) and shows nothing yet since Dec 2025 (t 0.6).",
    verdict: "weak", sure: "Mixed: clear in 2022–2025 only; nothing before, nothing yet since", usedOnSite: "Ranked (monthly)",
    next: "Re-run monthly. It moves to Supported only when it holds on months the design never saw (forward t of 2 or more over 24 months)." },
  { name: "Ranked list vs the average stock", question: "Does the Ranked top 10% beat the average stock, before costs?",
    result: "2022–2025: ahead of the average stock by 0.75% a month (t 3.46, before costs). Since Dec 2025 (11 months): ahead by 1.36% a month, but only borderline sure (t 1.7, before costs).",
    verdict: "weak", sure: "Close: t 3.46 in 2022–2025, t 1.7 since Dec 2025 (before costs)", usedOnSite: "Ranked",
    next: "Re-run monthly. If the 1.36% a month holds, about 4 more months could take t past 2 (our estimate, not a promise)." },
  { name: "Ranked list vs SPY, after costs", question: "Does the Ranked top 20 beat SPY after trading costs?",
    result: "The list on the site (version 3: $2B+ companies, at most 3 per industry), held with the buffer way, beat SPY after costs in 2022–2025 (+56% vs +52%, about +0.21% a month) and since Dec 2025 (+34% vs +8%, about +2.01% a month), but lagged it in 2017–2021 (+109% vs +127%).",
    verdict: "weak", sure: "Not yet: t 0.5 in 2022–2025, t 1.4 since Dec 2025 (after costs)", usedOnSite: "Ranked, with the buffer way of holding",
    next: "Re-run monthly. At the recent pace it needs about a year more to reach t 2; at the 2022–2025 pace, many years." },
  { name: "Momentum leaders", question: "Do steadily rising stocks keep rising?",
    result: "2022–2025: top 20 ahead of the average stock by 1.34% a month, only just above zero. Since Dec 2025 the top 20 lost money (−6.7%). After costs: no proven edge.",
    verdict: "none", sure: "Fairly clear: barely above zero in 2022–2025, a loss since Dec 2025", usedOnSite: "Momentum, shown as a watch list only", next: "Re-run automatically on the schedule above." },
  { name: "Switching off in weak markets", question: "Does stepping aside when the S&P 500 is under its 200-day average help?",
    result: "No. It did not help Momentum, and it hurt Ranked.", verdict: "none", sure: "Tested once, clear", usedOnSite: "Not used", next: "Re-run monthly. The button runs the Momentum version; the Ranked version runs on its own monthly schedule." },
  { name: "Chart BUY / SELL marks", question: "Do the liquidity marks on the chart show a good time to buy or sell?",
    result: "No. About 0% before costs (about −0.5% after costs), 160,000+ marks, 2022–2026.", verdict: "none", sure: "High: no edge shown, 160,000+ marks", usedOnSite: "Shown as descriptions, not signals", next: "Re-run automatically on the schedule above." },
  { name: "Sell after bad results", question: "Should you sell a Ranked stock when it drops 10% on results day?",
    result: "No. Selling did worse than just holding to month-end: on average 3.0% less per sale in 2022–2025 (15 sales) and 1.0% less since Dec 2025 (8 sales).",
    verdict: "none", sure: "Low: only 15 and 8 sales, and the rule failed its bar", usedOnSite: "Not used", next: "Re-run automatically on the schedule above." },
  { name: "Small-stock jumps", question: "After a small stock jumps 20%+ in a day, does it keep going?",
    result: "No, it falls back. Next day −1.8% against similar stocks, 20 days later −8.7% (2022–2025); the same in 2026. The bigger the jump, the bigger the fall.",
    verdict: "fell-back", sure: "High: repeated in all three periods", usedOnSite: "Warning on Movers", next: "Re-run automatically on the schedule above." },
  { name: "Insider cluster buys", question: "When three or more insiders buy their own company's shares within 30 days, does the stock beat the average stock?",
    result: "Rule written down on 18 Dec 2026 in docs/INSIDER_CLUSTER_BUYS_PREREGISTRATION.md. Test code is in place and scheduled; no run has finished yet, so there is no result.",
    verdict: "queued", sure: "None yet", usedOnSite: "Not used", next: "First scheduled run, then monthly." },
  { name: "After a big good results day", question: "After a $2B+ company jumps 10% or more on results day, does it keep beating SPY for the next 20 trading days?",
    result: "Run once on 18 Dec 2026. 2022–2025: 1,446 jumps, behind SPY by about 0.4% a month (t −0.7, before costs). Since Jan 2026 (11 months, 506 jumps): behind by about 1.1% a month (t −1.1). The pass bar was not met in either period, so there is no edge here.",
    verdict: "none", sure: "No edge found (t −0.7 in test, −1.1 forward)", usedOnSite: "Not used", next: "Monthly on the 8th; only new months are added." },
  { name: "New 52-week highs", question: "Do $2B+ stocks that close at a new 52-week high beat the average stock over the next 20 trading days?",
    result: "Rule written down on 18 Dec 2026 in docs/NEW_52_WEEK_HIGHS_PREREGISTRATION.md. Test code is in place and scheduled; no run has finished yet, so there is no result.",
    verdict: "queued", sure: "None yet", usedOnSite: "Not used", next: "First scheduled run (Sunday), then weekly." },
  { name: "Ranked in calm and stressed markets", question: "Does the Ranked top 10% beat the average stock in both calm and stressed markets?",
    result: "Rule written down on 18 Dec 2026 in docs/RANKED_CALM_VS_STRESSED_PREREGISTRATION.md. Test code is in place and scheduled; no run has finished yet, so there is no result.",
    verdict: "queued", sure: "None yet", usedOnSite: "Not used", next: "First scheduled run, then monthly." },
];

export type SavedResult = Partial<TrackRecordRow> & { recordedAt?: string };
const text = (x: unknown, max: number): x is string => typeof x === "string" && x.length > 0 && x.length <= max;
/** Lays recorded results over the hand-written rows: the committed file plus results published live by finished runs (newer wins). */
export function withResults(live: Record<string, SavedResult> = {}): TrackRecordRow[] {
  const saved = results as Record<string, SavedResult>;
  return baseRows.map((row) => {
    const a = saved[row.name], b = live[row.name];
    const pick = b && (!a || (b.recordedAt ?? "") >= (a.recordedAt ?? "")) ? b : a;
    const { result, verdict, sure, next } = pick ?? {};
    return text(result, 2000) && typeof verdict === "string" && verdict in verdictLabels && text(sure, 300) && text(next, 300)
      ? { ...row, result, verdict: verdict as Verdict, sure, next } : row;
  });
}
export const trackRecord: TrackRecordRow[] = withResults();

export const trackRecordNotes = [
  "None of these is a prediction. They describe what a fixed rule did in the past on real US data, including delisted companies.",
  "Each test was written down before it was run and run once. A failure stays recorded as a failure.",
  "Each run also reports all years since 2016 together. That shows whether an edge is steady, but it never decides a result, because picking the window after seeing the numbers would be cheating.",
  "The months since December 2025 are the real test, because the rules were fixed before those months happened. There are only 11 of them so far.",
  "Most tests re-run on a schedule (weekly or monthly) on newly arrived data. The rules never change between runs, so each run adds evidence instead of tuning. After a run, the four newest tests (insider buys, results-day jumps, 52-week highs, calm and stressed markets) write their own numbers onto their cards. The older cards are still updated by hand.",
];
