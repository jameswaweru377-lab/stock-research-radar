import { NextResponse } from "next/server";
import { createSecClient } from "../../../../lib/sec/client";
import { calculateFinancialRatios, extractFinancialFactHistory, extractFinancialFacts, findSecTicker, normalizeCik, normalizeRecentFilings } from "../../../../lib/sec/normalize";

export const dynamic = "force-dynamic";
const cachedSecFetch: typeof fetch = (input, init) => fetch(input, {
  ...init, cache: "force-cache", next: { revalidate: 21600 },
});

export async function GET(_request: Request, context: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await context.params;
  const userAgent = process.env.SEC_USER_AGENT;
  if (!userAgent) return NextResponse.json({
    status: "unavailable",
    reason: "SEC contact details are not configured. Set SEC_USER_AGENT on the server.",
  }, { status: 503 });

  try {
    const client = createSecClient(userAgent, cachedSecFetch);
    const issuer = findSecTicker(await client.getTickers(), symbol);
    if (!issuer) return NextResponse.json({
      status: "unavailable", reason: "Ticker is not present in the SEC company ticker file.",
    }, { status: 404 });
    const cik = normalizeCik(issuer.cik_str);
    if (!cik) return NextResponse.json({ status: "error", reason: "SEC returned an invalid CIK." }, { status: 502 });

    const [companyFacts, submissions] = await Promise.all([
      client.getCompanyFacts(cik), client.getSubmissions(cik),
    ]);
    const history = extractFinancialFactHistory(companyFacts);
    return NextResponse.json({
      status: "ok", source: "SEC EDGAR companyfacts and submissions",
      symbol: issuer.ticker, company: issuer.title, cik, retrievedAt: new Date().toISOString(),
      facts: extractFinancialFacts(companyFacts),
      history,
      ratios: calculateFinancialRatios(history),
      filings: normalizeRecentFilings(submissions),
      notes: [
        "SEC facts are reported accounting data, not live market prices.",
        "Ratios are calculated only from period-aligned reported facts; inspect each ratio basis.",
        "Values retain reported units and filing provenance; periods are not silently annualized.",
      ],
    });
  } catch (error) {
    return NextResponse.json({
      status: "error", reason: error instanceof Error ? error.message : "SEC data request failed.",
    }, { status: 502 });
  }
}
