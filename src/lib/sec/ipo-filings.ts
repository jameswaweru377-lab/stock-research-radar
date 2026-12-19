import type { SecSubmissionPayload } from "./types";

/** A US IPO that priced, as shown by the issuer's final prospectus (Form 424B4) on EDGAR. */
export type SecIpo = { cik: string; name: string; symbol: string | null; exchange: string | null; filed: string; url: string };
type Hit = { cik: string; name: string; symbol: string | null; filed: string; accession: string };

const PERIODIC = /^(?:10-K|10-KT|10-Q|20-F|40-F)(?:\/A)?$/;
const PROSPECTUS = /^424B[14]$/;
const day = /^\d{4}-\d{2}-\d{2}$/;

/** Reads EDGAR full-text search hits for Form 424B4. Unknown shapes give an empty list, never a guess. */
export function readProspectusHits(raw: unknown): Hit[] {
  const hits = (raw as { hits?: { hits?: unknown } })?.hits?.hits;
  if (!Array.isArray(hits)) return [];
  const seen = new Set<string>(), out: Hit[] = [];
  for (const hit of hits.slice(0, 200)) {
    const src = (hit as { _source?: Record<string, unknown> })?._source;
    const cik = Array.isArray(src?.ciks) ? src.ciks[0] : null, display = Array.isArray(src?.display_names) ? src.display_names[0] : null;
    const filed = src?.file_date, accession = src?.adsh;
    if (typeof cik !== "string" || !/^\d{10}$/.test(cik) || typeof display !== "string" || typeof filed !== "string" || !day.test(filed) || typeof accession !== "string" || !/^\d{10}-\d{2}-\d{6}$/.test(accession) || seen.has(cik)) continue;
    seen.add(cik);
    const name = display.replace(/\s*\(CIK \d+\)\s*$/, "").replace(/\s*\(([A-Z0-9., -]+)\)\s*$/, "").replace(/\s+/g, " ").trim();
    const tick = display.match(/\(([A-Z][A-Z0-9.-]{0,9})(?:,[^)]*)?\)\s*\(CIK/)?.[1] ?? null;
    if (!name || name.length > 160) continue;
    out.push({ cik, name, symbol: tick, filed, accession });
  }
  return out;
}

/** Keeps a 424B4 only when it is the issuer's first final prospectus and no annual or quarterly report came before it,
 * so follow-on offerings by companies already listed are left out. */
export function firstOffering(hit: Hit, submissions: SecSubmissionPayload | null): SecIpo | null {
  const recent = submissions?.filings?.recent, forms = recent?.form, dates = recent?.filingDate;
  if (!Array.isArray(forms) || !Array.isArray(dates) || forms.length !== dates.length) return null;
  for (let i = 0; i < forms.length; i++) {
    const date = dates[i];
    if (typeof date !== "string" || date > hit.filed) continue;
    if (PERIODIC.test(forms[i]) || PROSPECTUS.test(forms[i]) && date < hit.filed) return null;
  }
  const exchanges = Array.isArray(submissions?.exchanges) ? submissions.exchanges.filter((x): x is string => typeof x === "string" && x.length > 0) : [];
  const tickers = Array.isArray(submissions?.tickers) ? submissions.tickers.filter((x): x is string => typeof x === "string" && /^[A-Z][A-Z0-9.-]{0,9}$/.test(x)) : [];
  return { cik: hit.cik, name: hit.name, symbol: tickers[0] ?? hit.symbol, exchange: exchanges[0] ?? null, filed: hit.filed,
    url: "https://www.sec.gov/Archives/edgar/data/" + Number(hit.cik) + "/" + hit.accession.replace(/-/g, "") + "/" };
}

/** A loose key for matching the same company across feeds: "Kartoon Studios Acquisition Corp" and "KARTOON STUDIOS ACQUISITION CORP." agree. */
export const companyKey = (name: string) => name.toLowerCase().replace(/\b(inc|corp|corporation|ltd|limited|plc|co|company|holdings?|ag|sa|nv|llc|lp|the)\b/g, "").replace(/[^a-z0-9]/g, "").slice(0, 24);
