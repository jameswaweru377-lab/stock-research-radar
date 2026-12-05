import Link from "next/link";
import { CompanyLogo } from "./company-logo";
import type { CompanyResearch, PerformanceEvidence } from "../lib/studio/types";
import type {SessionQuote} from "../lib/market/session-quote";
import styles from "./market-heatmap.module.css";

export function comparableMoves(companies: readonly CompanyResearch[], benchmark: PerformanceEvidence | null) {
  if (!benchmark || benchmark.status !== "ok" || !benchmark.asOf || !benchmark.source) return [];
  const asOf = benchmark.asOf;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(asOf) || !Number.isFinite(Date.parse(asOf)) || new Date(asOf).toISOString().slice(0, 10) !== asOf) return [];
  return companies.flatMap((company) => {
    const evidence = company.performance;
    const change = evidence.returns["1d"];
    if (evidence.status !== "ok" || evidence.asOf !== asOf || evidence.source !== benchmark.source || evidence.adjustmentMethod !== benchmark.adjustmentMethod || change === null || !Number.isFinite(change)) return [];
    return [{ symbol: company.symbol, name: company.name, change }];
  }).sort((a, b) => a.symbol.localeCompare(b.symbol));
}

export function MarketHeatmap({companies,quotes={}}:{companies:readonly CompanyResearch[];quotes?:Record<string,SessionQuote>}) {
  const visible=companies.filter(company=>quotes[company.symbol]).map(company=>({symbol:company.symbol,name:company.name,quote:quotes[company.symbol]}));
  const max=Math.max(1,...visible.map(move=>Math.abs(move.quote.changePercent??0)));
  return <section className={styles.heatmap} aria-label="Tracked stocks latest market observation heatmap">
    <div className={styles.heading}><h3>Market pulse · Latest</h3><span>{visible.length} of {companies.length} tracked · latest provider observations</span></div>
    {visible.length?<div className={styles.tiles}>{visible.map(({symbol,name,quote})=>{const change=quote.changePercent;return <Link key={symbol} href={`/stocks/${encodeURIComponent(symbol)}`} className={styles.tile} data-tone={change===null?"neutral":change>0?"positive":change<0?"negative":"neutral"} style={{backgroundColor:`color-mix(in srgb, var(--heat-color) ${change===null?8:Math.round(10+32*Math.abs(change)/max)}%, var(--panel))`}} title={name+" · "+(quote.feed??"market data")+" · "+quote.asOf+(quote.status==="stale"?" · Stale":quote.session?" · "+quote.session:"")}><strong className={styles.pulseSymbol}><CompanyLogo symbol={symbol} size={19}/>{symbol}</strong><span>{change===null?"N/A":(change>0?"+":"")+change.toFixed(2)+"%"}</span></Link>})}</div>:<p>Latest market quotes unavailable.</p>}
  </section>;
}

/** Area tiers reflect absolute session change, never rank or ownership. */
export function researchTileSize(change: number | undefined, max: number): "large" | "medium" | "small" {
  if (change === undefined || !Number.isFinite(change) || !Number.isFinite(max) || max <= 0 || change === 0) return "small";
  const fraction = Math.abs(change) / max;
  return fraction >= 0.65 ? "large" : fraction >= 0.25 ? "medium" : "small";
}

/** All ranked profiles, with today's verified quote only. No historical fallback. */
export function ResearchTreemap({ranked,quotes={}}:{companies?:CompanyResearch[];benchmark?:PerformanceEvidence|null;ranked:CompanyResearch[];quotes?:Record<string,SessionQuote>}) {
  const changeFor=(symbol:string)=>{const value=quotes[symbol]?.changePercent;return typeof value==="number"&&Number.isFinite(value)?value:undefined;};
  const max=Math.max(0,...ranked.map(company=>Math.abs(changeFor(company.symbol)??0)));
  const tiles=ranked.map((company,index)=>({company,index,change:changeFor(company.symbol)})).sort((a,b)=>Math.abs(b.change??0)-Math.abs(a.change??0)||a.index-b.index);
  return <div className={styles.treemap}>
    <div className={styles.mapHeading}><h2>Research shortlist heatmap</h2><Link href="#studio-shortlist">All research →</Link></div>
    <p className={styles.mapLegend}>{ranked.length} ranked · Latest verified market observation · Stale values remain labelled · Extended-session prices may be delayed or indicative</p>
    {ranked.length?<div className={styles.allRankedGrid}>{tiles.map(({company,index})=>{
      const quote=quotes[company.symbol];
      const change=changeFor(company.symbol);
      const trend=change===undefined||change===0?"neutral":change>0?"positive":"negative";
      return <Link className={styles.mapTile} key={company.symbol} href={"/stocks/"+encodeURIComponent(company.symbol)} data-tone={trend} data-size={researchTileSize(change,max)} title={quote?company.name+" · "+(quote.feed??"market data")+" · "+quote.asOf+(quote.status==="stale"?" · Stale":quote.session?" · "+quote.session:""):company.name+" · Market quote unavailable"} style={{backgroundColor:`color-mix(in srgb, var(--heat-color) ${change===undefined?8:Math.round(25+50*Math.abs(change)/Math.max(max,0.01))}%, var(--panel))`}}>
        <div className={styles.tileHeading}><strong>{company.symbol}</strong><CompanyLogo symbol={company.symbol} size={24}/></div><span className={styles.mapName}>#{index+1} · {company.name}</span><span className={styles.mapChange}>{change===undefined?"Unavailable":`${change>0?"+":""}${change.toFixed(2)}%`}</span>
      </Link>;
    })}</div>:<p className={styles.mapEmpty}>No ranked research profiles available.</p>}
  </div>;
}
