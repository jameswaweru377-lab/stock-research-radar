/**
 * Bounded, metadata-only research links from the already fetched SEC
 * Submissions API. This module never reads filing contents, makes additional
 * network requests, or interprets ownership, transaction size or direction.
 *
 * https://www.sec.gov/search-filings/edgar-application-programming-interfaces
 * https://www.sec.gov/search-filings/edgar-search-assistance/accessing-edgar-data
 * https://www.sec.gov/search-filings/edgar-search-assistance/using-edgar-research-investments
 * https://www.sec.gov/rules-regulations/staff-guidance/frequently-asked-questions-about-form-13f
 */
const dayMs = 86_400_000;
const lookbackDays = 730;
const maxSubmissionRows = 3_000;
const accessionPattern = /^\d{10}-\d{2}-\d{6}$/;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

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

function instantMs(value: unknown): number | null {
  if (typeof value !== "string" || dateMs(value.slice(0, 10)) === null ||
    !/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)) return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export type OwnershipDisclosureKind = "insider" | "beneficial" | "institutional-manager" | "proxy" | "annual-report";
type DisclosureScope = "associated-filing" | "reporting-manager" | "issuer-report";
export type OwnershipDisclosure = {
  kind: OwnershipDisclosureKind;
  form: string;
  filed: string;
  reportDate: string | null;
  accession: string;
  /** Filing index, not a user-supplied document URL. */
  url: string;
  label: string;
  scope: DisclosureScope;
};

export type OwnershipDisclosureEvidence = {
  /** Status describes bounded filing metadata, not underlying holdings or transaction coverage. */
  status: "ok" | "partial" | "unavailable";
  source: "SEC EDGAR Submissions";
  cik: string | null;
  checkedAt: string | null;
  /** Most recent retained filing date, not a transaction or holdings date. */
  asOf: string | null;
  lookbackDays: number;
  reason: string;
  records: OwnershipDisclosure[];
};

const limits: Record<OwnershipDisclosureKind, number> = {
  insider: 20, beneficial: 15, "institutional-manager": 8, proxy: 4, "annual-report": 4,
};

type Definition = Pick<OwnershipDisclosure, "kind" | "label" | "scope">;
const definitions: Record<string, Definition> = {
  "3": { kind: "insider", scope: "associated-filing", label: "Initial statement of beneficial ownership" },
  "4": { kind: "insider", scope: "associated-filing", label: "Statement of changes in beneficial ownership" },
  "5": { kind: "insider", scope: "associated-filing", label: "Annual statement of beneficial ownership" },
  "SC 13D": { kind: "beneficial", scope: "associated-filing", label: "Schedule 13D beneficial-ownership disclosure" },
  "SC 13G": { kind: "beneficial", scope: "associated-filing", label: "Schedule 13G beneficial-ownership disclosure" },
  "SCHEDULE 13D": { kind: "beneficial", scope: "associated-filing", label: "Schedule 13D beneficial-ownership disclosure" },
  "SCHEDULE 13G": { kind: "beneficial", scope: "associated-filing", label: "Schedule 13G beneficial-ownership disclosure" },
  "13F-HR": { kind: "institutional-manager", scope: "reporting-manager", label: "Reporting manager holdings report" },
  "13F-NT": { kind: "institutional-manager", scope: "reporting-manager", label: "Reporting manager holdings notice" },
  "DEF 14A": { kind: "proxy", scope: "issuer-report", label: "Definitive proxy statement; governance and ownership context" },
  "10-K": { kind: "annual-report", scope: "issuer-report", label: "Annual report; review risk factors and segment information" },
  "20-F": { kind: "annual-report", scope: "issuer-report", label: "Foreign issuer annual report; review risk factors and segment information" },
  "40-F": { kind: "annual-report", scope: "issuer-report", label: "Canadian issuer annual report; review risk factors and segment information" },
};

function classify(form: unknown): Definition | null {
  if (typeof form !== "string" || form.length > 25) return null;
  const amended = form.endsWith("/A");
  const base = amended ? form.slice(0, -2) : form;
  if (!Object.hasOwn(definitions, base)) return null;
  const definition = definitions[base];
  return amended ? { ...definition, label: definition.label + " (amendment)" } : definition;
}

const caution = "Metadata only: these are historical filing links associated with the selected CIK, not verified insider transactions, holding percentages, share amounts, or trade direction. Confirm the subject issuer and reporting person in each ownership filing. Form 13F describes the reporting manager, not institutional ownership in this issuer. Proxy and annual reports provide links for reviewing governance, risks and segments; contents are not extracted. Absence of a filing does not establish an absence of holdings, transactions or risks.";
const bounds = "Recent submissions only, within 730 days of the check; at most 20 insider, 15 beneficial-ownership, 8 manager, 4 proxy and 4 annual-report links. Older submissions archives are not loaded.";

export function normalizeOwnershipDisclosures(
  payload: unknown, expectedCik: string, checkedAt: string, now = new Date(),
): OwnershipDisclosureEvidence {
  const cik = canonicalCik(expectedCik);
  const checkedMs = instantMs(checkedAt);
  const base = {
    source: "SEC EDGAR Submissions" as const, cik, lookbackDays,
    checkedAt: checkedMs !== null && Number.isFinite(now.getTime()) && checkedMs <= now.getTime() ? checkedAt : null,
  };
  const unavailable = (reason: string): OwnershipDisclosureEvidence =>
    ({ ...base, status: "unavailable", asOf: null, reason: reason + " " + caution, records: [] });

  if (!cik || !base.checkedAt || checkedMs === null || !isRecord(payload) ||
      canonicalCik(payload.cik) !== cik || !isRecord(payload.filings) || !isRecord(payload.filings.recent))
    return unavailable("Issuer submissions or the check timestamp could not be validated.");

  const recent = payload.filings.recent;
  if (!Array.isArray(recent.form) || !Array.isArray(recent.filingDate) || !Array.isArray(recent.accessionNumber) ||
    recent.form.length !== recent.filingDate.length || recent.form.length !== recent.accessionNumber.length)
    return unavailable("Required recent-filing columns are missing or misaligned.");

  if (recent.acceptanceDateTime !== undefined &&
      (!Array.isArray(recent.acceptanceDateTime) || recent.acceptanceDateTime.length !== recent.form.length))
    return unavailable("Acceptance-date column is malformed or misaligned.");
  const alignedReports = Array.isArray(recent.reportDate) && recent.reportDate.length === recent.form.length
    ? recent.reportDate : null;
  const cutoff = dateMs(new Date(checkedMs).toISOString().slice(0, 10))!;
  const minimum = cutoff - lookbackDays * dayMs;
  let incomplete = recent.form.length > maxSubmissionRows || recent.reportDate !== undefined && !alignedReports;
  const byAccession = new Map<string, OwnershipDisclosure>();
  const conflicts = new Set<string>();

  for (let index = 0; index < Math.min(recent.form.length, maxSubmissionRows); index++) {
    const form: unknown = recent.form[index];
    const definition = classify(form);
    if (!definition || typeof form !== "string") continue;
    const filed: unknown = recent.filingDate[index];
    const filedMs = dateMs(filed);
    const accession: unknown = recent.accessionNumber[index];
    if (filedMs === null || filedMs > cutoff || typeof accession !== "string" || !accessionPattern.test(accession)) {
      incomplete = true;
      continue;
    }
    if (filedMs < minimum) continue;
    const accepted: unknown = Array.isArray(recent.acceptanceDateTime) ? recent.acceptanceDateTime[index] : null;
    if (accepted !== undefined && accepted !== null && accepted !== "") {
      const acceptedMs = instantMs(accepted);
      if (acceptedMs === null || acceptedMs > checkedMs) {
        incomplete = true;
        continue;
      }
    }
    const report: unknown = alignedReports?.[index];
    const reportMs = dateMs(report);
    const reportDate = reportMs !== null && reportMs <= filedMs ? String(report) : null;
    if (report !== undefined && report !== null && report !== "" && !reportDate) incomplete = true;

    const row: OwnershipDisclosure = {
      ...definition, form, accession, filed: String(filed), reportDate,
      url: "https://www.sec.gov/Archives/edgar/data/" + Number(cik) + "/" + accession.replaceAll("-", "") + "/" + accession + "-index.htm",
    };
    const existing = byAccession.get(accession);
    if (existing && JSON.stringify(existing) !== JSON.stringify(row)) {
      incomplete = true;
      conflicts.add(accession);
      byAccession.delete(accession);
    } else if (!conflicts.has(accession)) byAccession.set(accession, row);
  }
  const counts = new Map<OwnershipDisclosureKind, number>();
  const records = [...byAccession.values()].sort((a, b) => b.filed.localeCompare(a.filed) || b.accession.localeCompare(a.accession))
    .filter(row => {
      const count = counts.get(row.kind) ?? 0;
      if (count >= limits[row.kind]) { incomplete = true; return false; }
      counts.set(row.kind, count + 1);
      return true;
    });

  return {
    ...base, status: incomplete ? "partial" : "ok", asOf: records[0]?.filed ?? null, records,
    reason: [caution, bounds, incomplete ? "Some metadata were invalid, conflicting or limited." : "",
      records.length ? "" : "No qualifying filing links were returned in the checked window."].filter(Boolean).join(" "),
  };
}
