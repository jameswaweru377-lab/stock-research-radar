import type { CompanyResearch, MarketResearch, NewsEvidence } from "./types";

export type AnalystTopic = "financial-coverage" | "revenue" | "earnings" | "cash-flow" | "leverage" | "valuation" |
  "financial-health" | "price-coverage" | "price-return" | "relative-return" | "volatility" | "market-coverage" |
  "market-regime" | "news-coverage" | "material-news" | "business-risk" | "research-validation";
export type AnalystItem = {
  id: string;
  topic: AnalystTopic;
  text: string;
  source: string;
  value?: number;
};
export type AnalystBrief = {
  symbol: string;
  mode: "deterministic";
  summary: string;
  facts: AnalystItem[];
  strengths: AnalystItem[];
  cautions: AnalystItem[];
  questions: AnalystItem[];
};

const num = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const dated = (value: string | null): value is string => !!value && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  num(Date.parse(value + "T00:00:00Z")) && new Date(value + "T00:00:00Z").toISOString().slice(0, 10) === value;
const stamp = (value: string | null): value is string => !!value && dated(value.slice(0, 10)) &&
  /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && num(Date.parse(value));
const pct = (value: number) => value.toFixed(1) + "%";
const usd = (value: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 }).format(value);
const safeSource = (value: string, fallback: string) => typeof value === "string" && value.trim().length > 0 && value.length <= 100 ? value.replace(/[\u0000-\u001f\u007f]/g, " ").trim() : fallback;

/**
 * A repeatable explanation of the existing evidence, not AI, a score, or a
 * recommendation. No arbitrary provider headlines, company reasoning, user
 * portfolio data, or market summaries enter the narrative. Status and date
 * gates originate in the independently validated company snapshot; each
 * reported metric retains the relevant date/source context.
 */
export function deriveAnalystBrief(company: CompanyResearch, market: MarketResearch, news: NewsEvidence): AnalystBrief {
  const facts: AnalystItem[] = [], strengths: AnalystItem[] = [], cautions: AnalystItem[] = [], questions: AnalystItem[] = [];
  const add = (group: AnalystItem[], prefix: string, topic: AnalystTopic, text: string, source: string, value?: number) =>
    group.push({ id: prefix + "-" + topic, topic, text, source, ...(num(value) ? { value } : {}) });
  const fact = (topic: AnalystTopic, text: string, source: string, value?: number) => add(facts, "fact", topic, text, source, value);
  const strength = (topic: AnalystTopic, text: string, source: string) => add(strengths, "strength", topic, text, source);
  const caution = (topic: AnalystTopic, text: string, source: string) => add(cautions, "caution", topic, text, source);
  const question = (topic: AnalystTopic, text: string, source = "Research checklist") => add(questions, "question", topic, text, source);

  const { fundamentals: f, performance: p, symbol } = company;
  const financialValid = f.symbol === symbol && (f.status === "ok" || f.status === "partial") && dated(f.asOf) && stamp(f.retrievedAt);
  const financialSource = safeSource(f.source, "Financial statements") + (financialValid ? ", financial period reference " + f.asOf : "");
  const performanceValid = p.symbol === symbol && p.status === "ok" && p.adjustmentMethod === "split" && dated(p.asOf) && stamp(p.retrievedAt);
  const priceSource = safeSource(p.source, "Daily price data") + (performanceValid ? ", completed session " + p.asOf : "");
  const benchmarkValid = market.benchmark === "SPY" && market.performance.symbol === "SPY" && market.performance.status === "ok" &&
    market.performance.adjustmentMethod === "split" && dated(market.performance.asOf) && stamp(market.performance.retrievedAt) && market.regime !== "Unavailable";
  const benchmarkSource = safeSource(market.performance.source, "Broad-market proxy") + (benchmarkValid ? ", SPY completed session " + market.performance.asOf : "");
  const newsSource = safeSource(news.source, "Provider news") + (stamp(news.retrievedAt) ? ", retrieved " + news.retrievedAt : "");
  const linkedMaterial = news.items.filter(item => item.material === true && item.symbols.includes(symbol) && stamp(item.publishedAt));
  const unconfirmed = linkedMaterial.some(item => item.unconfirmedSymbols?.includes(symbol));
  const flagged = linkedMaterial.length > 0 || company.status === "under-review";
  const newsValidated = news.status === "ok" && stamp(news.retrievedAt);

  if (!financialValid) {
    caution("financial-coverage", "Comparable dated financial evidence is unavailable. Financial quality cannot be inferred.", financialSource);
    question("financial-coverage", "Which recent issuer filings contain aligned revenue, income and cash-flow statements?");
  } else {
    if (f.status === "partial" || f.coverage !== 1) caution("financial-coverage", "Financial evidence is incomplete. Available reported figures do not establish overall financial health.", financialSource);
    if (num(f.revenueGrowth)) {
      fact("revenue", "Reported annual revenue changed " + pct(f.revenueGrowth) + " against the comparable prior fiscal year.", financialSource, f.revenueGrowth);
      if (f.revenueGrowth > 0) strength("revenue", "Revenue grew across the comparable reported years.", financialSource);
      if (f.revenueGrowth < 0) caution("revenue", "Revenue fell across the comparable reported years.", financialSource);
      question("revenue", "What explains the revenue change: underlying demand, pricing, acquisitions or other factors?");
    } else question("revenue", "Are comparable annual revenue statements available?");
    if (num(f.profitGrowth)) {
      fact("earnings", "Reported annual earnings changed " + pct(f.profitGrowth) + " against the comparable prior fiscal year.", financialSource, f.profitGrowth);
      if (f.profitGrowth > 0) strength("earnings", "Reported earnings improved from a positive comparison base.", financialSource);
      if (f.profitGrowth < 0) caution("earnings", "Reported earnings fell from their positive comparison base.", financialSource);
    } else question("earnings", "Do compatible earnings periods and a positive comparison base support a growth calculation?");
    if (num(f.freeCashFlow)) {
      fact("cash-flow", "Reported annual free cash flow was " + usd(f.freeCashFlow) + " (operating cash flow less reported capital expenditure).", financialSource, f.freeCashFlow);
      if (f.freeCashFlow > 0) strength("cash-flow", "The reported annual cash-flow proxy was positive.", financialSource);
      else caution("cash-flow", "Reported annual free cash flow was non-positive; review liquidity and cash requirements.", financialSource);
    } else caution("cash-flow", "Aligned reported free cash flow is unavailable. Cash generation is unassessed.", financialSource);
    question("cash-flow", "Can operating cash generation support capital spending and financing needs?");
    if (num(f.debtToAssets) && f.debtToAssets >= 0) fact("leverage", "Reported debt-to-assets was " + pct(f.debtToAssets) + ". This is not total liabilities/assets.", financialSource, f.debtToAssets);
    else question("leverage", "Are complete debt components and assets aligned to the same reporting date?");
    if (num(f.financialScore) && f.financialScore >= 0 && f.financialScore <= 100 && ["Strong", "Healthy", "Mixed", "Weak"].includes(f.financialHealth)) {
      fact("financial-health", "The existing provisional financial-health rubric classified the evidence as " + f.financialHealth + ".", financialSource);
    }
    if (f.valuation === "Not meaningful") caution("valuation", "A P/E estimate is not meaningful without positive reported annual earnings.", financialSource);
    else if (num(f.pe) && f.pe > 0 && performanceValid) {
      fact("valuation", "Approximate fiscal-year P/E: " + f.pe.toFixed(1) + "× (not trailing twelve months).", financialSource + "; " + priceSource, f.pe);
      caution("valuation", "A low or high earnings multiple alone does not prove undervaluation or overvaluation. Consider sector, share classes and corporate actions.", financialSource);
    } else caution("valuation", "A comparable earnings-multiple estimate is unavailable. Valuation remains unassessed.", financialSource);
    question("valuation", "How do comparable peer valuations and the latest filings change the interpretation of this multiple?");
  }

  const annual = p.returns["1y"], broadAnnual = market.performance.returns["1y"];
  if (!performanceValid) {
    caution("price-coverage", "Validated recent completed-session price evidence is unavailable or stale; direction and returns are not inferred.", priceSource);
    question("price-coverage", "Can the authorized provider supply comparable completed-session history?");
  } else {
    if (num(annual)) fact("price-return", "One-year split-adjusted price return was " + pct(annual) + " (excludes dividends). Past gains do not establish future gains.", priceSource, annual);
    else question("price-return", "Is a comparable one-year price window available?");
    if (num(p.volatility) && p.volatility >= 0) {
      fact("volatility", "Recent annualized historical price volatility was " + pct(p.volatility) + ".", priceSource, p.volatility);
      if (p.volatility >= 40 || (benchmarkValid && num(market.performance.volatility) && market.performance.volatility > 0 && p.volatility > 2 * market.performance.volatility))
        caution("volatility", "Historical price volatility was elevated by the research threshold; price swings may be substantial.", priceSource);
    } else question("volatility", "Are the historical price observations adequate to measure volatility?");
  }
  if (!benchmarkValid) caution("market-coverage", "Comparable market-proxy evidence is unavailable; no current market direction is inferred.", benchmarkSource);
  else {
    // The correlated proxy is not a comprehensive market assessment.
    const regimes = ["Bullish trend", "Bearish trend", "Sideways market", "High volatility", "Crisis conditions"];
    if (regimes.includes(market.regime)) fact("market-regime", "The SPY price-based market proxy was classified as " + market.regime.toLowerCase() + ".", benchmarkSource);
    if (performanceValid && p.asOf === market.performance.asOf && num(annual) && num(broadAnnual) && num(annual - broadAnnual)) {
      const relative = annual - broadAnnual;
      fact("relative-return", "One-year price performance was " + Math.abs(relative).toFixed(1) + " percentage points " + (relative >= 0 ? "above" : "below") + " SPY.", priceSource + "; " + benchmarkSource, relative);
      if (relative > 0 && company.status === "researched" && !flagged && financialValid && f.status === "ok" && f.coverage === 1 && newsValidated && num(p.volatility) && p.volatility < 40 &&
          num(market.performance.volatility) && market.performance.volatility > 0 && p.volatility <= 2 * market.performance.volatility) {
        strength("relative-return", "Historical price performance was " + relative.toFixed(1) + " percentage points above SPY on matched sessions; this does not predict future returns.", priceSource + "; " + benchmarkSource);
      } else if (relative < 0) caution("relative-return", "Historical price performance trailed the matched SPY proxy.", priceSource + "; " + benchmarkSource);
    } else question("relative-return", "Can company and benchmark prices be aligned to the same completed session and return window?");
  }

  if (!newsValidated) caution("news-coverage", "Current bounded news coverage is unavailable or incomplete. The absence of a visible alert is not evidence of safety.", newsSource);
  else {
    fact("news-coverage", "Provider news was checked for the tracked research universe.", newsSource);
    caution("news-coverage", "The bounded news query does not establish that all material events are known. Provider delay and completeness are uncertain.", newsSource);
  }
  if (flagged) {
    caution("material-news", linkedMaterial.length ? "Potential material news was tagged for this company (" + linkedMaterial.length + " reported " + (linkedMaterial.length === 1 ? "article" : "articles") + ")" + (unconfirmed ? "; at least one issuer association is unconfirmed" : "") + ". Review and reassess the evidence; price impact is not established." : "The independent evidence gate marks this company for review. No price impact is established.", newsSource);
    question("material-news", "Does an official company announcement or filing confirm the event, issuer association and scope?");
  } else question("news-coverage", "Have recent official filings and company announcements been checked for events outside this limited feed?");
  if (/biotech|pharma|therapeutic|clinical/i.test(company.industry)) {
    caution("business-risk", "Drug-development businesses may face clinical, regulatory, product-concentration and funding risks. These are industry risks, not claims about an individual event.", "Industry research checklist");
    question("business-risk", "What do official trial results, product concentration, cash runway and regulatory filings show?");
  } else question("business-risk", "What competitive, customer-concentration, operating and funding risks do the issuer's filings describe?");
  question("research-validation", "Which assumptions and evidence gaps could invalidate this interpretation?");

  const summary = flagged ? "Review required. Potential material developments need independent verification; price impact is not established." :
    company.status !== "researched" || !financialValid || f.status !== "ok" || f.coverage !== 1 || !performanceValid || !benchmarkValid || p.asOf !== market.performance.asOf || !newsValidated ?
      "Evidence is incomplete. Some dated observations may be useful, but an overall conclusion is not supported." :
      "Dated evidence supports a provisional research narrative. Historical strengths do not establish future gains, financial suitability or an investment decision.";
  return { symbol, mode: "deterministic", summary, facts, strengths, cautions, questions };
}
