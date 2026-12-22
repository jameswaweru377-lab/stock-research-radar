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
    result: "The first version of the score ranked stocks better than chance in 2022–2025 (t 3.14), but its top 10% was not surely ahead of its bottom 10% (about 1% a month, t 1.73), and in 2017–2021 it was weak (t 1.57). The score on the site now is version 2, built after seeing those results: it showed little evidence in 2017–2021 (t 0.4), passed its historical 2022–2025 test (t 2.65), and showed little evidence in the later historical Dec 2025–Oct 2026 check (t 0.6). None is a completed prospective test of today's rule.",
    verdict: "weak", sure: "Mixed historical evidence; no completed independent prospective test yet", usedOnSite: "Ranked (monthly)",
    next: "Re-run monthly. Supported requires 24 completed, genuinely new months from Jan 2027 or later, with positive evidence and t of 2 or more; not before 2029." },
  { name: "Ranked list vs the average stock", question: "Does the Ranked top 10% beat the average stock, before costs?",
    result: "2022–2025: ahead of the average stock by 0.75% a month (t 3.46, before costs). Since Dec 2025 (11 months): ahead by 1.36% a month, but only borderline sure (t 1.7, before costs).",
    verdict: "weak", sure: "Close: t 3.46 in 2022–2025, t 1.7 since Dec 2025 (before costs)", usedOnSite: "Ranked",
    next: "Re-run monthly. Historical results stay separate; Supported needs 24 completed genuinely new months and t of 2 or more, not just four more retrospective months." },
  { name: "Ranked list vs SPY, after costs", question: "Does the Ranked top 20 beat SPY after trading costs?",
    result: "The list on the site (version 3: $2B+ companies, at most 3 per industry), held with the buffer way, beat SPY after costs in 2022–2025 (+56% vs +52%, about +0.21% a month) and since Dec 2025 (+34% vs +8%, about +2.01% a month), but lagged it in 2017–2021 (+109% vs +127%). The list on the site also moves companies under their 10-month average price to the back; these figures do not include that rule.",
    verdict: "weak", sure: "Not yet: t 0.5 in 2022–2025, t 1.4 since Dec 2025 (after costs)", usedOnSite: "Ranked, with the buffer way of holding",
    next: "Re-run monthly against SPY after costs. Historical estimates cannot establish when the prospective test will pass; 24 genuinely new months and t of 2 or more are required." },
  { name: "Momentum leaders", question: "Do steadily rising stocks keep rising?",
    result: "First version of the rule (stocks up at least 15% over 12 months), 2022–2025: top 20 ahead of the average stock by 1.34% a month, only just above zero. Rule used now (at least 40%), since Dec 2025: the top 20 lost money (−6.7%). After costs: no proven edge.",
    verdict: "none", sure: "Fairly clear: barely above zero in 2022–2025, a loss since Dec 2025", usedOnSite: "Momentum, shown as a watch list only", next: "Re-run automatically on the schedule above." },
  { name: "Switching off in weak markets", question: "Does stepping aside when the S&P 500 is under its 200-day average help?",
    result: "No. It did not help Momentum, and it hurt Ranked.", verdict: "none", sure: "Tested once, clear", usedOnSite: "Not used", next: "Re-run monthly. The button runs the Momentum version; the Ranked version runs on its own monthly schedule." },
  { name: "Chart BUY / SELL marks", question: "Do the liquidity marks on the chart show a good time to buy or sell?",
    result: "No. About 0% before costs (about −0.5% after costs), 160,000+ marks, 2022–2026.", verdict: "none", sure: "High: no edge shown, 160,000+ marks", usedOnSite: "Shown as descriptions, not signals", next: "Re-run automatically on the schedule above." },
  { name: "Sell after bad results", question: "Should you sell a Ranked stock when it drops 10% on results day?",
    result: "No. Selling did worse than just holding to month-end: on average 3.0% less per sale in 2022–2025 (15 sales) and 1.0% less since Dec 2025 (8 sales).",
    verdict: "none", sure: "Low: only 15 and 8 sales, and the rule failed its bar", usedOnSite: "Not used", next: "Re-run automatically on the schedule above." },
  { name: "Small-stock jumps", question: "Is the warning on Movers right? After a small stock jumps 20%+ in a day, does it usually fall back?",
    result: "Yes. The test was written down with \"falls back\" as one of its possible answers, and that is the answer it gave. Next day: −1.8% against similar small stocks in 2022–2025 (t −6.4) and −1.2% in 2026 (t −1.9). Twenty days later: −8.7% (t −10.6) and −14.0% (t −10.4). The bigger the jump, the bigger the fall. The 2026 days had already happened when the rule was written (15 Dec 2026), but the rule was not built on them; days from 2027 are the first truly new ones. So the warning on Movers is backed; a jump is a reason to wait, not to rush. It is not a reason to sell short.",
    verdict: "supported", sure: "High: 12,000+ jumps in 2022–2025 and 3,800 in 2026, same answer each time (the next-day number in 2026 is just under t 2; the 5- and 20-day numbers are far past it)", usedOnSite: "Warning on Movers", next: "Re-run automatically on the schedule above. It goes back to yellow if the 2026 fall disappears." },
  { name: "Insider cluster buys", question: "When three or more insiders buy their own company's shares within 30 days, does the stock beat the average stock?",
    result: "Rule written down on 18 Dec 2026 in docs/INSIDER_CLUSTER_BUYS_PREREGISTRATION.md. Test code is in place and scheduled; no run has finished yet, so there is no result.",
    verdict: "queued", sure: "None yet", usedOnSite: "Not used", next: "First scheduled run, then monthly." },
  { name: "After a big good results day", question: "After a $2B+ company jumps 10% or more on results day, does it keep beating SPY for the next 20 trading days?",
    result: "Run once on 18 Dec 2026. 2022–2025: 1,446 jumps, behind SPY by about 0.4% over 20 trading days (t −0.7, after costs). Since Jan 2026 (11 months, 506 jumps): behind by about 1.1% over 20 trading days (t −1.1, after costs). The pass bar was not met in either period, so there is no edge here.",
    verdict: "none", sure: "No edge found (t −0.7 in test, −1.1 forward)", usedOnSite: "Not used", next: "Monthly on the 8th; only new months are added." },
  { name: "New 52-week highs", question: "Do $2B+ stocks that close at a new 52-week high beat the average stock over the next 20 trading days?",
    result: "Rule written down on 18 Dec 2026 in docs/NEW_52_WEEK_HIGHS_PREREGISTRATION.md. Test code is in place and scheduled; no run has finished yet, so there is no result.",
    verdict: "queued", sure: "None yet", usedOnSite: "Not used", next: "First scheduled run (Sunday), then weekly." },
  { name: "Ranked in calm and stressed markets", question: "Does the Ranked top 10% beat the average stock in both calm and stressed markets?",
    result: "Rule written down on 18 Dec 2026 in docs/RANKED_CALM_VS_STRESSED_PREREGISTRATION.md. Test code is in place and scheduled; no run has finished yet, so there is no result.",
    verdict: "queued", sure: "None yet", usedOnSite: "Not used", next: "First scheduled run, then monthly." },
  { name: "Strong and rising", question: "Do companies that are rising and growing sales and profit beat SPY and the Rising steadily list, after costs?",
    result: "Run once on 19 Dec 2026 (rule in docs/STRONG_AND_RISING_PREREGISTRATION.md). Top 20, buffer way, after costs: 2022–2025 +81% vs SPY +52%; since Dec 2025 +6% vs SPY +8%, although its average month was ahead (+0.6% a month), because it fell 33% at one point. It beat the Rising steadily stand-in in both. It met the rule for going on the site, but neither edge is sure (t 0.7 and t 0.2), and it lagged SPY in 2017–2021.",
    verdict: "weak", sure: "Low: t 0.7 in 2022–2025, t 0.2 since Dec 2025 (after costs)", usedOnSite: "Ranked, Strong and rising tab (the default)", next: "Re-run monthly on the 10th with the same rule." },
  { name: "Strong but down", question: "Do big, profitable companies that have fallen 15–60% from their high beat SPY, and beat the same strong companies that did not fall?",
    result: "No. Run once on 19 Dec 2026 (rule written down first in docs/STRONG_BUT_DOWN_PREREGISTRATION.md). Top 20, buffer way, after costs: 2022–2025 +4% vs SPY +52%; since Dec 2025 +9% vs SPY +8%. The same strong companies without waiting for a fall did better in every period: +65% and +28%. So a fall has not been a good reason to buy, even in a strong company.",
    verdict: "none", sure: "Fairly clear: behind SPY in 2022–2025 (t −1.6) and behind the strong companies that did not fall in every period", usedOnSite: "Strong but down list, as a place to start research", next: "Re-run monthly on the 11th with the same rule." },
  { name: "10-month average rule on Ranked", question: "Does moving companies below their 10-month average price to the back of the Ranked list help?",
    result: "The first version (10-month average plus a 3-month market check) failed its test on 19 Dec 2026: it did not raise the return per month and doubled trading. The 10-month part on its own looked better in every period (2022–2025 +72% vs +56% for the list without it, after costs), but it was picked after seeing those numbers, so it proves nothing yet. The site uses it now and re-tests it starting with Nov 2026 data; that early re-test is historical/exploratory, not a genuinely new period.",
    verdict: "queued", sure: "None yet for the re-test; the first version failed", usedOnSite: "Ranked Companies list, \"Below avg now\" tag", next: "An early re-test can be reported in March 2027; that includes historical months and cannot establish Supported. Continue monthly on the 6th." },
];

export type SavedResult = Partial<TrackRecordRow> & { recordedAt?: string };
const text = (x: unknown, max: number): x is string => typeof x === "string" && x.length > 0 && x.length <= max;
/** Lays recorded results over the hand-written rows: the committed file plus results published live by finished runs (newer wins). */
export function withResults(live: Record<string, SavedResult> = {}): TrackRecordRow[] {
  const saved = results as Record<string, SavedResult>;
  return baseRows.map((row) => {
    const ok = (x?: SavedResult) => !!x && text(x.result, 2000) && typeof x.verdict === "string" && x.verdict in verdictLabels && text(x.sure, 300) && text(x.next, 300);
    const a = ok(saved[row.name]) ? saved[row.name] : undefined, b = ok(live[row.name]) ? live[row.name] : undefined;
    const pick = b && (!a || (b.recordedAt ?? "") >= (a.recordedAt ?? "")) ? b : a;  // bad data is skipped, newer valid wins
    return pick ? { ...row, result: pick.result!, verdict: pick.verdict as Verdict, sure: pick.sure!, next: pick.next! } : row;
  });
}
export const trackRecord: TrackRecordRow[] = withResults();

export const trackRecordNotes = [
  "None of these is a prediction. They describe what a fixed rule did in the past on real US data, including delisted companies.",
  "Each rule was written down before its first run, and later scheduled runs repeat the same rule. A failure stays recorded as a failure.",
  "Each run also reports all years since 2016 together. That shows whether an edge is steady, but it never decides a result, because picking the window after seeing the numbers would be cheating.",
  "The original tests used a later historical check starting in December 2025 (or January 2026). Those outcomes had already happened when the rules were written in December 2026. They are useful historical evidence, not a genuinely prospective test. For the current frozen rules, only new completed observations from January 2027 onward count as independent prospective evidence.",
  "Most tests re-run on a schedule (weekly or monthly) on newly arrived data. The rules never change between runs, so each run adds evidence instead of tuning. After a run, four tests (insider buys, results-day jumps, 52-week highs, calm and stressed markets) write their own numbers onto their cards. The other cards are updated by hand.",
  "For a list that tries to beat the market, green requires the original test to pass and positive prospective evidence with t of 2 or more over at least 24 completed new months from January 2027, so not before 2029. Some event tests also require a minimum number of events. The green small-stock-jump warning is a separate historical warning, not a proven trading edge or an independent prospective result. Later rule changes require a new dated test.",
];
