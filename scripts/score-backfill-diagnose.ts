/** Throwaway diagnostic: prints which SEC concepts each stock actually reports, so scoring gaps can be explained. Publishes nothing. */
import { createSecClient } from "../src/lib/sec/client";
import { extractFinancialFactHistory, findSecTicker, normalizeCik } from "../src/lib/sec/normalize";
import type { SecCompanyFactsPayload } from "../src/lib/sec/types";
import { patchFacts } from "../src/lib/studio/score-backfill-patch";
import { assessFundamentals } from "../src/lib/studio/fundamentals";

const agent = process.env.SEC_USER_AGENT;
if (!agent) throw Error("SEC_USER_AGENT missing");
const symbols = (process.env.DIAG_SYMBOLS ?? "NVDA,AMD,AMZN,WMT,META,JPM").split(",");
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const client = createSecClient(agent);
const tickers = await client.getTickers();
const GROUPS: Record<string, RegExp> = {
  revenue: /^(Revenue|Sales)/, liabilities: /^Liabilities/, assets: /^Assets$/, income: /^(NetIncomeLoss|ProfitLoss)/,
  opcash: /^NetCashProvidedBy.*Operating/, capex: /^(PaymentsToAcquire(PropertyPlant|Productive)|PaymentsForCapital)/, equity: /^StockholdersEquity/,
};
type Obs = { end?: string; filed?: string; form?: string; val?: number; start?: string };
for (const s of symbols) {
  await sleep(500);
  const cik = normalizeCik(findSecTicker(tickers, s)?.cik_str ?? "");
  if (!cik) { console.log(s, "no CIK"); continue; }
  const payload: SecCompanyFactsPayload = await client.getCompanyFacts(cik);
  console.log(`=== ${s} ${cik}`);
  const history = extractFinancialFactHistory(payload, 20, new Date(), { revenue: 40, netIncome: 40, dilutedEps: 40 });
  console.log("history rows:", ["revenue", "netIncome", "totalAssets", "totalLiabilities", "stockholdersEquity", "operatingCashFlow", "capitalExpenditures", "sharesOutstanding"]
    .map(m => `${m}=${history[m]?.length ?? 0}${history[m]?.[0] ? "(" + history[m][0].end + ")" : ""}`).join(" "));
  const gaap = (payload.facts as Record<string, Record<string, { units?: Record<string, Obs[]> }>>)["us-gaap"] ?? {};
  for (const [group, re] of Object.entries(GROUPS)) {
    const rows = Object.entries(gaap).filter(([tag]) => re.test(tag)).flatMap(([tag, f]) => Object.entries(f.units ?? {}).filter(([u]) => u === "USD").map(([, obs]) => {
      const annual = obs.filter(o => o.form === "10-K");
      const last = [...obs].sort((a, b) => (b.end ?? "").localeCompare(a.end ?? ""))[0];
      return `${tag}: n=${obs.length} 10-K=${annual.length} latestEnd=${last?.end} latestFiled=${last?.filed}`;
    })).filter(l => /latestEnd=(2019|202)/.test(l));
    console.log(` ${group}:`, rows.length ? "\n   " + rows.slice(0, 14).join("\n   ") : "none with data since 2019");
  }
  // What the scorer sees at sample dates, after the backfill-only patch.
  const patched = patchFacts(payload).payload;
  for (const d of (process.env.DIAG_ASOF ?? "").split(",").filter(Boolean)) {
    const asOf = new Date(d + "T23:59:59Z");
    const h = extractFinancialFactHistory(patched, 20, asOf, { revenue: 40, netIncome: 40, dilutedEps: 40 });
    const f = assessFundamentals(s, { status: "ok", source: "x", symbol: s, company: s, cik, retrievedAt: asOf.toISOString(), facts: [], history: h, ratios: [], filings: [] }, 100, asOf);
    console.log(` as of ${d}: status=${f.status} fin=${f.financialScore} growth=${f.growthScore} pe=${f.pe} cov=${f.coverage}`);
    for (const c of f.cautions) if (/unavailable|unassessed|missing/i.test(c)) console.log("   caution:", c.slice(0, 150));
    for (const m of ["revenue", "netIncome", "operatingCashFlow", "capitalExpenditures", "totalLiabilities"])
      console.log(`   ${m}:`, (h[m] ?? []).filter(r => r.form.startsWith("10-K")).slice(0, 3).map(r => `${r.tag.slice(0, 22)} ${r.start ?? ""}..${r.end} filed ${r.filed} ${r.value}`).join(" | ") || "none");
  }
  for (const pattern of (process.env.DIAG_RAW ?? "").split(",").filter(x => x.startsWith("~"))) {
    const re = new RegExp(pattern.slice(1));
    for (const [tag, f] of Object.entries(gaap).filter(([t]) => re.test(t))) {
      const rows = (f.units?.USD ?? []).filter(o => (o.form ?? "").startsWith("10-K") && (o.end ?? "") >= "2019-01-01" && (o.end ?? "") <= "2023-12-31");
      if (rows.length) console.log(` tag ${tag}: 10-K rows ${rows.length}, ends ${[...new Set(rows.map(o => o.end))].sort().join(" ")}, filed ${[...new Set(rows.map(o => o.filed))].sort().join(" ")}`);
    }
  }
  for (const tag of (process.env.DIAG_RAW ?? "").split(",").filter(x => x && !x.startsWith("~"))) {
    const rows = (gaap[tag]?.units?.USD ?? []).filter(o => (o.form ?? "").startsWith("10-K") && (o.end ?? "") >= "2018-06-01" && (o.end ?? "") <= "2023-12-31");
    console.log(` raw ${tag} 10-K rows:`, rows.length ? "\n   " + rows.map(o => `${o.start ?? ""}..${o.end} filed ${o.filed} ${o.form} ${o.val}`).join("\n   ") : "none");
  }
  const dei = ((payload.facts as Record<string, Record<string, { units?: Record<string, Obs[]> }>>).dei?.EntityCommonStockSharesOutstanding?.units?.shares ?? []).slice(-6);
  console.log(" dei shares (last 6):", dei.map(o => `${o.end}/${o.filed}/${o.form}/${o.val}`).join(" | "));
}
