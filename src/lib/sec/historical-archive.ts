import type { SecCompanyFactsPayload, SecSubmissionPayload } from "./types";

const concepts = [
  "Assets", "Liabilities", "StockholdersEquity", "NetIncomeLoss", "OperatingIncomeLoss",
  "RevenueFromContractWithCustomerExcludingAssessedTax",
  "NetCashProvidedByUsedInOperatingActivities", "PaymentsToAcquirePropertyPlantAndEquipment",
] as const;
const balances = new Set<string>(concepts.slice(0, 3));
const periodic = /^(?:10-[KQ]|20-F|40-F)(?:\/A)?$/;

export type SecArchiveRows = {
  filing: { accession: string; cik: string; form: string; available_at: string };
  facts: { accession: string; cik: string; concept: string; period_start: string; period_end: string; amount_usd: number }[];
};

function validDay(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value);
  return Number.isFinite(+date) && date.toISOString().startsWith(value);
}

export function latestSecArchiveRows(cik: string, company: SecCompanyFactsPayload, submissions: SecSubmissionPayload, now: Date): SecArchiveRows | undefined {
  const recent = submissions.filings?.recent;
  if (!recent || !Array.isArray(recent.form) || !Array.isArray(recent.accessionNumber) || !Array.isArray(recent.acceptanceDateTime)) return;
  let latest: SecArchiveRows["filing"] | undefined;
  for (const [index, form] of recent.form.entries()) {
    const accession = recent.accessionNumber[index];
    const stamp = recent.acceptanceDateTime[index];
    if (typeof form !== "string" || !periodic.test(form) || typeof accession !== "string" ||
        !/^\d{10}-\d{2}-\d{6}$/.test(accession) || typeof stamp !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(stamp)) continue;
    const date = new Date(stamp);
    if (!Number.isFinite(+date) || date > now || +date < +now - 730 * 86_400_000) continue;
    const accepted = date.toISOString();
    if (!latest || accepted > latest.available_at || (accepted === latest.available_at && accession > latest.accession)) {
      latest = { accession, cik, form, available_at: accepted };
    }
  }
  if (!latest) return;
  const filing = latest;
  const facts: SecArchiveRows["facts"] = [];
  for (const concept of concepts) {
    const values = company.facts?.["us-gaap"]?.[concept]?.units?.USD;
    if (!Array.isArray(values)) continue;
    const candidates = values.flatMap(item => {
      if (!item || item.accn !== filing.accession || item.form !== filing.form || !validDay(item.end) ||
          item.end > filing.available_at.slice(0, 10) || typeof item.val !== "number" ||
          !Number.isFinite(item.val) || Math.abs(item.val) > 1e19) return [];
      const start = item.start ?? (balances.has(concept) ? item.end : null);
      if (!validDay(start) || start > item.end) return [];
      return [{ accession: filing.accession, cik, concept, period_start: start, period_end: item.end, amount_usd: item.val }];
    }).sort((a, b) => b.period_end.localeCompare(a.period_end) || b.period_start.localeCompare(a.period_start));
    const first = candidates[0];
    if (first && !candidates.some(item => item.period_start === first.period_start &&
        item.period_end === first.period_end && item.amount_usd !== first.amount_usd)) facts.push(first);
  }
  return { filing, facts };
}
