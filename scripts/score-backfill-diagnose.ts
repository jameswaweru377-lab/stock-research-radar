/** Throwaway diagnostic: prints which SEC concepts each stock actually reports, so scoring gaps can be explained. Publishes nothing. */
import { createSecClient } from "../src/lib/sec/client";
import { extractFinancialFactHistory, findSecTicker, normalizeCik } from "../src/lib/sec/normalize";
import type { SecCompanyFactsPayload } from "../src/lib/sec/types";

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
    console.log(` ${group}:`, rows.length ? "\n   " + rows.slice(0, 8).join("\n   ") : "none with data since 2019");
  }
  const dei = ((payload.facts as Record<string, Record<string, { units?: Record<string, Obs[]> }>>).dei?.EntityCommonStockSharesOutstanding?.units?.shares ?? []).slice(-6);
  console.log(" dei shares (last 6):", dei.map(o => `${o.end}/${o.filed}/${o.form}/${o.val}`).join(" | "));
}
