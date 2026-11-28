/**
 * Evidence from existing public SEC responses. No new request, no filing-body
 * interpretation, no market-impact/ranking inference.
 * SEC API: https://www.sec.gov/search-filings/edgar-application-programming-interfaces
 * Item definitions: https://www.sec.gov/submit-filings/filer-support-resources/how-do-i-guides/understand-automated-conformance-rules-for-edgar-data-fields
 * Share-count tagging limitations: https://www.sec.gov/newsroom/whats-new/osd-announcement-2210-dqreminder-entitycommonstocksharesoutstanding
 */
const dayMs = 86_400_000;
const lookbackDays = 90;
const maxEvents = 20;
const maxSubmissionRows = 1_500;
const maxShareRows = 5_000;
const maxShareAge = 180;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const accessionPattern = /^\d{10}-\d{2}-\d{6}$/;

function canonicalCik(value: unknown): string | null {
  if (typeof value !== "string" && typeof value !== "number") return null;
  const digits = String(value);
  return /^\d{1,10}$/.test(digits) && Number(digits) > 0 ? digits.padStart(10, "0") : null;
}
function dateMs(value: unknown): number | null {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const ms = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value ? ms : null;
}
function validCheckTime(value: string, now: Date): boolean {
  return Number.isFinite(now.getTime()) && typeof value === "string" &&
    dateMs(value.slice(0, 10)) !== null && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) &&
    Number.isFinite(Date.parse(value)) && Date.parse(value) <= now.getTime() && now.getTime() - Date.parse(value) <= dayMs;
}
function filingUrl(cik: string, accession: string): string {
  return "https://www.sec.gov/Archives/edgar/data/" + Number(cik) + "/" + accession.replaceAll("-", "") + "/" + accession + "-index.htm";
}

type Category = "Leadership" | "Earnings" | "Financing" | "Operations" | "Regulatory" | "Governance" | "Accounting" | "Other";
export type FilingTopic = { code: string; category: Category; label: string; review: boolean };
const topicDefinitions: Record<string, Omit<FilingTopic, "code">> = {
  "1.01": { category: "Operations", label: "Material agreement entered into", review: true },
  "1.02": { category: "Operations", label: "Material agreement terminated", review: true },
  "1.03": { category: "Financing", label: "Bankruptcy or receivership report", review: true },
  "1.04": { category: "Regulatory", label: "Mine-safety disclosure", review: true },
  "1.05": { category: "Operations", label: "Material cybersecurity incident disclosure", review: true },
  "2.01": { category: "Operations", label: "Completed asset acquisition or disposal", review: true },
  "2.02": { category: "Earnings", label: "Reported operating or financial results", review: true },
  "2.03": { category: "Financing", label: "New direct or off-balance-sheet financial obligation", review: true },
  "2.04": { category: "Financing", label: "Event changing or accelerating financial obligations", review: true },
  "2.05": { category: "Operations", label: "Exit or disposal cost disclosure", review: true },
  "2.06": { category: "Accounting", label: "Material impairment report", review: true },
  "3.01": { category: "Regulatory", label: "Listing notice, compliance or transfer disclosure", review: true },
  "3.02": { category: "Financing", label: "Unregistered equity sale disclosure", review: true },
  "3.03": { category: "Governance", label: "Material change to security-holder rights", review: true },
  "4.01": { category: "Accounting", label: "Auditor change", review: true },
  "4.02": { category: "Accounting", label: "Non-reliance on prior financial reporting or audit", review: true },
  "5.01": { category: "Governance", label: "Change of company control", review: true },
  "5.02": { category: "Leadership", label: "Leadership, board or executive compensation disclosure", review: true },
  "5.03": { category: "Governance", label: "Charter, bylaws or fiscal-year change", review: true },
  "5.04": { category: "Governance", label: "Employee-benefit-plan trading suspension disclosure", review: true },
  "5.05": { category: "Governance", label: "Ethics-code change or waiver", review: true },
  "5.06": { category: "Governance", label: "Shell-company status change", review: true },
  "5.07": { category: "Governance", label: "Shareholder voting disclosure", review: false },
  "5.08": { category: "Governance", label: "Shareholder nomination disclosure", review: false },
  "6.01": { category: "Other", label: "Asset-backed securities information", review: false },
  "6.02": { category: "Other", label: "Asset-backed securities servicer or trustee change", review: true },
  "6.03": { category: "Financing", label: "Asset-backed securities credit-support change", review: true },
  "6.04": { category: "Financing", label: "Asset-backed securities distribution failure", review: true },
  "6.05": { category: "Other", label: "Asset-backed securities disclosure update", review: false },
  "6.06": { category: "Other", label: "Static-pool disclosure", review: false },
  "7.01": { category: "Other", label: "Regulation FD disclosure; specific topic not inferred", review: false },
  "8.01": { category: "Other", label: "Other event; specific topic not inferred", review: false },
  "9.01": { category: "Other", label: "Financial statements or exhibits", review: false },
};
const eventForms = new Set(["8-K", "8-K/A", "6-K", "6-K/A"]);
export type IssuerEvent = {
  accession: string; form: string; filed: string; reportDate: string | null; url: string;
  topics: FilingTopic[]; review: boolean;
};
export type IssuerEventEvidence = {
  status: "ok" | "partial" | "unavailable"; source: "SEC EDGAR Submissions";
  cik: string | null; checkedAt: string | null; lookbackDays: number; reason: string; events: IssuerEvent[];
};

export function normalizeIssuerEvents(payload: unknown, expectedCik: string, checkedAt: string, now = new Date()): IssuerEventEvidence {
  const cik = canonicalCik(expectedCik);
  const base = { source: "SEC EDGAR Submissions" as const, cik, lookbackDays, checkedAt: validCheckTime(checkedAt, now) ? checkedAt : null };
  const unavailable = (reason: string): IssuerEventEvidence => ({ ...base, checkedAt: null, status: "unavailable", reason, events: [] });
  if (!cik || !base.checkedAt || !record(payload) || canonicalCik(payload.cik) !== cik || !record(payload.filings) || !record(payload.filings.recent))
    return unavailable("Issuer submissions or the check timestamp could not be validated.");
  const recent = payload.filings.recent;
  if (!Array.isArray(recent.form) || !Array.isArray(recent.filingDate) || !Array.isArray(recent.accessionNumber))
    return unavailable("Required recent-filing columns are unavailable.");

  const today = dateMs(now.toISOString().slice(0, 10))!;
  const minimum = today - lookbackDays * dayMs;
  let incomplete = recent.form.length > maxSubmissionRows ||
    recent.form.length !== recent.filingDate.length || recent.form.length !== recent.accessionNumber.length;
  const byAccession = new Map<string, IssuerEvent>();
  for (let i = 0; i < Math.min(recent.form.length, maxSubmissionRows); i++) {
    const form: unknown = recent.form[i];
    if (typeof form !== "string" || !eventForms.has(form)) continue;
    const filed: unknown = recent.filingDate[i];
    const filedMs = dateMs(filed);
    const accession: unknown = recent.accessionNumber[i];
    if (filedMs === null || filedMs > today || typeof accession !== "string" || !accessionPattern.test(accession)) {
      incomplete = true;
      continue;
    }
    if (filedMs < minimum) continue;
    const rawReport: unknown = Array.isArray(recent.reportDate) ? recent.reportDate[i] : null;
    const reportMs = dateMs(rawReport);
    const reportDate = reportMs !== null && reportMs <= filedMs ? String(rawReport) : null;
    if (rawReport && !reportDate) incomplete = true;

    const topics: FilingTopic[] = [];
    if (form.startsWith("8-K")) {
      const rawItems: unknown = Array.isArray(recent.items) ? recent.items[i] : null;
      if (typeof rawItems !== "string" || rawItems.length > 250 || !rawItems.trim()) incomplete = true;
      else {
        const codes = [...new Set(rawItems.split(",").map(value => value.trim()))];
        for (const code of codes) {
          if (!/^\d\.\d{2}$/.test(code)) { incomplete = true; continue; }
          const known = topicDefinitions[code];
          if (!known) incomplete = true;
          topics.push({ code, ...(known ?? { category: "Other", label: "Unmapped filing item; read original report", review: false }) });
        }
      }
    }
    const row: IssuerEvent = { accession, form, filed: String(filed), reportDate, url: filingUrl(cik, accession), topics, review: topics.some(topic => topic.review) };
    const existing = byAccession.get(accession);
    if (existing) {
      if (JSON.stringify(existing) !== JSON.stringify(row)) incomplete = true;
      continue;
    }
    byAccession.set(accession, row);
  }
  const sorted = [...byAccession.values()].sort((a, b) => b.filed.localeCompare(a.filed) || b.accession.localeCompare(a.accession));
  if (sorted.length > maxEvents) incomplete = true;
  const events = sorted.slice(0, maxEvents);
  const reason = [
    "Up to 20 recent current reports from the past 90 days. Filings indicate reported disclosure topics, not verified event details, future schedules or price impact.",
    incomplete ? "Some items, dates or rows were missing, unknown or invalid, or the result was limited." : "",
    !events.length ? "No qualifying reports were returned; this does not establish that no events occurred." : "",
  ].filter(Boolean).join(" ");
  return { ...base, status: incomplete ? "partial" : "ok", reason, events };
}

const shareTags = [["dei", "EntityCommonStockSharesOutstanding"], ["us-gaap", "CommonStockSharesOutstanding"]] as const;
const shareForms = new Set(["10-K", "10-Q", "20-F", "40-F"]);
export type ShareObservation = {
  shares: number; asOf: string; filed: string; form: string; accession: string;
  taxonomy: "dei" | "us-gaap"; tag: "EntityCommonStockSharesOutstanding" | "CommonStockSharesOutstanding"; url: string;
};
export type ShareCountEvidence = {
  status: "ok" | "partial" | "unavailable"; source: "SEC EDGAR Company Facts"; checkedAt: string | null;
  latest: ShareObservation | null;
  comparison: { prior: ShareObservation; changePercent: number; daysApart: number; basis: "Reported counts, not split-adjusted" } | null;
  reason: string;
};
const shareCaution = "Reported counts are not split-adjusted or reconciled across share classes. A count change does not prove dilution, issuance, buybacks or changes in ownership rights. Review splits, acquisitions, class changes and the original filings.";
const baseForm = (form: string) => form.replace(/\/A$/, "");

export function assessShareCounts(payload: unknown, expectedCik: string, checkedAt: string, now = new Date()): ShareCountEvidence {
  const cik = canonicalCik(expectedCik);
  const base = { source: "SEC EDGAR Company Facts" as const, checkedAt: validCheckTime(checkedAt, now) ? checkedAt : null };
  const unavailable = (reason: string): ShareCountEvidence => ({ ...base, status: "unavailable", latest: null, comparison: null, reason });
  if (!cik || !base.checkedAt || !record(payload) || canonicalCik(payload.cik) !== cik || !record(payload.facts))
    return unavailable("Issuer share-count data or the check timestamp could not be validated.");

  const today = dateMs(now.toISOString().slice(0, 10))!;
  const byTagDate = new Map<string, ShareObservation[]>();
  for (const [taxonomy, tag] of shareTags) {
    const facts = payload.facts[taxonomy];
    const metric = record(facts) ? facts[tag] : null;
    if (!record(metric) || !record(metric.units) || !Array.isArray(metric.units.shares)) continue;
    if (metric.units.shares.length > maxShareRows) return unavailable("Share-count source exceeds the bounded validation limit.");
    for (const raw of metric.units.shares) {
      if (!record(raw) || raw.start !== undefined && raw.start !== null || typeof raw.form !== "string" || !shareForms.has(baseForm(raw.form)) ||
          typeof raw.val !== "number" || !Number.isSafeInteger(raw.val) || raw.val <= 0 ||
          typeof raw.accn !== "string" || !accessionPattern.test(raw.accn)) continue;
      const asOfMs = dateMs(raw.end), filedMs = dateMs(raw.filed);
      if (asOfMs === null || filedMs === null || asOfMs > filedMs || filedMs > today || today - asOfMs > 600 * dayMs) continue;
      const observed: ShareObservation = { shares: raw.val, asOf: String(raw.end), filed: String(raw.filed), form: raw.form, accession: raw.accn, taxonomy, tag, url: filingUrl(cik, raw.accn) };
      const key = tag + "|" + observed.asOf;
      const rows = byTagDate.get(key) ?? [];
      rows.push(observed);
      byTagDate.set(key, rows);
    }
  }

  const resolved: ShareObservation[] = [];
  const ambiguousDates = new Set<string>();
  for (const rows of byTagDate.values()) {
    rows.sort((a, b) => b.filed.localeCompare(a.filed) || b.accession.localeCompare(a.accession));
    const latest = rows[0];
    const sameLatestFilingDate = rows.filter(row => row.filed === latest.filed);
    if (sameLatestFilingDate.some(row => row.shares !== latest.shares) ||
        (rows.some(row => row.shares !== latest.shares) && !latest.form.endsWith("/A"))) {
      ambiguousDates.add(latest.asOf);
      continue;
    }
    resolved.push(latest);
  }
  const byDate = new Map<string, number>();
  for (const row of resolved) {
    const previous = byDate.get(row.asOf);
    if (previous !== undefined && previous !== row.shares) ambiguousDates.add(row.asOf);
    else byDate.set(row.asOf, row.shares);
  }
  resolved.sort((a, b) => b.asOf.localeCompare(a.asOf) || b.filed.localeCompare(a.filed) || a.taxonomy.localeCompare(b.taxonomy));
  const latest = resolved[0];
  const mostRecentAmbiguity = [...ambiguousDates].sort().at(-1);
  if (!latest || mostRecentAmbiguity && mostRecentAmbiguity >= latest.asOf)
    return unavailable("No unambiguous actual common-share count could be validated. Multiple share-class contexts or inconsistent tags may be present.");
  if (today - dateMs(latest.asOf)! > maxShareAge * dayMs)
    return unavailable("No validated actual common-share count within the recent 180-day window.");

  // A similar-year interval, same concept/taxonomy and matching periodic-form
  // family minimizes mismatched dates; it does not resolve splits or classes.
  const latestMs = dateMs(latest.asOf)!;
  const prior = resolved.filter(row => row.tag === latest.tag && row.taxonomy === latest.taxonomy &&
      baseForm(row.form) === baseForm(latest.form) && !ambiguousDates.has(row.asOf) &&
      (latestMs - dateMs(row.asOf)!) / dayMs >= 330 && (latestMs - dateMs(row.asOf)!) / dayMs <= 400)
    .sort((a, b) => Math.abs((latestMs - dateMs(a.asOf)!) / dayMs - 365) - Math.abs((latestMs - dateMs(b.asOf)!) / dayMs - 365))[0];
  if (!prior) return { ...base, status: "partial", latest, comparison: null, reason: "No comparable same-tag and same-form count about one year earlier was found. " + shareCaution };
  const changePercent = (latest.shares - prior.shares) / prior.shares * 100;
  return {
    ...base, status: "ok", latest, comparison: { prior, changePercent, daysApart: (latestMs - dateMs(prior.asOf)!) / dayMs, basis: "Reported counts, not split-adjusted" },
    reason: shareCaution,
  };
}

/** Small, manually checked primary-source calendar. Never estimates dates from
 * fiscal cadence. Hide passed events and expire the whole verification after
 * seven days until a human rechecks official sources. No web scraping. */
type UpcomingEvent = {
  symbol: string; title: string; kind: "Investor presentation" | "Earnings call"; scheduledAt: string;
  verifiedOn: string; url: string; corroborationUrl: string;
};
const verifiedOn = "2026-11-28";
const upcoming: readonly UpcomingEvent[] = [
  { symbol: "NVDA", title: "UBS technology and AI investor conference", kind: "Investor presentation", scheduledAt: "2026-12-01T14:35:00Z", verifiedOn,
    url: "https://investor.nvidia.com/news/press-release-details/2026/NVIDIA-Announces-Upcoming-Event-for-Financial-Community-5d06fa639/default.aspx",
    corroborationUrl: "https://investor.nvidia.com/events-and-presentations/events-and-presentations/event-details/2026/UBS-Global-Technology-and-AI-Conference-2026-v2uBKdJHGN/default.aspx" },
  { symbol: "JPM", title: "Goldman Sachs financial services investor conference", kind: "Investor presentation", scheduledAt: "2026-12-09T15:00:00Z", verifiedOn,
    url: "https://www.jpmorganchase.com/ir/news/2026/jpmc-to-present-at-the-goldman-sachs-us-financial-services-conference",
    corroborationUrl: "https://www.jpmorganchase.com/ir" },
  { symbol: "JPM", title: "Fourth-quarter 2026 earnings conference call", kind: "Earnings call", scheduledAt: "2027-01-14T13:30:00Z", verifiedOn,
    url: "https://www.jpmorganchase.com/ir/news/2025/jpmc-announces-conference-calls-to-review-first-quarter-second-quarter-third-quarter-and-fourth-quarter-2026-earnings",
    corroborationUrl: "https://www.jpmorganchase.com/ir" },
];
export function getCuratedUpcomingEvents(symbol: string, now = new Date()): UpcomingEvent[] {
  const ms = now.getTime(), verification = dateMs(verifiedOn)!;
  if (!Number.isFinite(ms) || ms < verification || ms >= verification + 7 * dayMs) return [];
  return upcoming.filter(event => event.symbol === symbol.toUpperCase() && Date.parse(event.scheduledAt) > ms);
}

/** Separate, narrow ranking-review gate. Routine results, generic notices,
 * and other current-report topics are displayed but do not trigger this gate. */
const criticalCodes = ["1.03", "3.01", "4.02", "5.02"] as const;
type CriticalCode = typeof criticalCodes[number];
const critical = (value: unknown): value is CriticalCode => typeof value === "string" && criticalCodes.includes(value as CriticalCode);
export type OfficialReview = {
  source: "SEC EDGAR Submissions"; cik: string; checkedAt: string;
  filings: { accession: string; form: "8-K" | "8-K/A"; filed: string; url: string; codes: CriticalCode[] }[];
};
type OfficialReviewDecision =
  | { status: "none" | "invalid" }
  | { status: "review" | "stale"; filing: OfficialReview["filings"][number]; topics: string[] };

/** Revalidate at the ranking decision, including cached evidence. A known
 * critical filing in the active seven-day window stays paused if the last
 * check is older than a day; a malformed gate is never interpreted as an event. */
export function evaluateOfficialReview(review: OfficialReview | undefined | null, now = new Date()): OfficialReviewDecision {
  if (review === undefined || review === null) return { status: "none" };
  if (!record(review) || typeof review.checkedAt !== "string") return { status: "invalid" };
  const checkMs = Date.parse(review.checkedAt);
  const checkDate = new Date(checkMs);
  const cik = canonicalCik(review.cik);
  if (review.source !== "SEC EDGAR Submissions" || !cik || !Number.isFinite(now.getTime()) ||
      !validCheckTime(review.checkedAt, checkDate) || checkMs > now.getTime() ||
      !Array.isArray(review.filings) || !review.filings.length || review.filings.length > 5)
    return { status: "invalid" };
  const checkDay = dateMs(checkDate.toISOString().slice(0, 10))!;
  const today = dateMs(now.toISOString().slice(0, 10))!;
  let newest: OfficialReview["filings"][number] | null = null;
  const seen = new Set<string>();
  for (const filing of review.filings) {
    if (!record(filing)) return { status: "invalid" };
    const date = dateMs(filing.filed);
    if ((filing.form !== "8-K" && filing.form !== "8-K/A") || typeof filing.accession !== "string" || !accessionPattern.test(filing.accession) ||
        seen.has(filing.accession) || date === null || date > checkDay ||
        filing.url !== filingUrl(cik, filing.accession) || !Array.isArray(filing.codes) ||
        !filing.codes.length || filing.codes.length > criticalCodes.length || new Set(filing.codes).size !== filing.codes.length ||
        !filing.codes.every(critical)) return { status: "invalid" };
    seen.add(filing.accession);
    if (today - date <= 7 * dayMs && (!newest || filing.filed > newest.filed)) newest = filing;
  }
  if (!newest) return { status: "none" };
  return { status: now.getTime() - checkMs > dayMs ? "stale" : "review", filing: newest, topics: newest.codes.map(code => topicDefinitions[code].label) };
}

export function deriveOfficialReview(evidence: IssuerEventEvidence | undefined, expectedCik: string, now = new Date()): OfficialReview | null {
  const cik = canonicalCik(expectedCik);
  if (!evidence || (evidence.status !== "ok" && evidence.status !== "partial") || !cik ||
      evidence.cik !== cik || !evidence.checkedAt || !validCheckTime(evidence.checkedAt, now)) return null;
  const today = dateMs(now.toISOString().slice(0, 10))!;
  const filings = evidence.events.flatMap((event): OfficialReview["filings"] => {
    if (event.form !== "8-K" && event.form !== "8-K/A") return [];
    const date = dateMs(event.filed);
    if (date === null || date > today || today - date > 7 * dayMs) return [];
    const codes = [...new Set(event.topics.map(topic => topic.code).filter(critical))];
    return codes.length ? [{ accession: event.accession, form: event.form, filed: event.filed, url: event.url, codes }] : [];
  }).sort((a,b) => b.filed.localeCompare(a.filed)).slice(0, 5);
  if (!filings.length) return null;
  const review: OfficialReview = { source: "SEC EDGAR Submissions", cik, checkedAt: evidence.checkedAt, filings };
  return evaluateOfficialReview(review, now).status === "review" ? review : null;
}
