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
  const max=Math.max(1,...visible.map(move=>Math.abs(move.quote.changePercent)));
  return <section className={styles.heatmap} aria-label="Tracked stocks today’s US session heatmap">
    <div className={styles.heading}><h3>Market pulse · Today</h3><span>{visible.length} of {companies.length} tracked · IEX</span></div>
    {visible.length?<div className={styles.tiles}>{visible.map(({symbol,name,quote})=><Link key={symbol} href={`/stocks/${encodeURIComponent(symbol)}`} className={styles.tile} data-tone={quote.changePercent>0?"positive":quote.changePercent<0?"negative":"neutral"} style={{backgroundColor:`color-mix(in srgb, var(--heat-color) ${Math.round(10+32*Math.abs(quote.changePercent)/max)}%, var(--panel))`}} title={name+" · Alpaca IEX · "+quote.asOf}><strong className={styles.pulseSymbol}><CompanyLogo symbol={symbol} size={19}/>{symbol}</strong><span>{quote.changePercent>0?"+":""}{quote.changePercent.toFixed(2)}%</span></Link>)}</div>:<p>Current-session quotes unavailable.</p>}
  </section>;
}

/** All ranked profiles, with today's verified quote only. No historical fallback. */
export function ResearchTreemap({ranked,quotes={}}:{companies?:CompanyResearch[];benchmark?:PerformanceEvidence|null;ranked:CompanyResearch[];quotes?:Record<string,SessionQuote>}) {
  const max=Math.max(1,...ranked.map(company=>Math.abs(quotes[company.symbol]?.changePercent??0)));
  return <div className={styles.treemap}>
    <div className={styles.mapHeading}><h2>Research shortlist heatmap</h2><Link href="#studio-shortlist">All research →</Link></div>
    <p className={styles.mapLegend}>{ranked.length} ranked · Today’s US session · IEX vs prior close</p>
    {ranked.length?<div className={styles.allRankedGrid}>{ranked.map((company,index)=>{
      const quote=quotes[company.symbol];
      const change=quote?.changePercent;
      const trend=change===undefined||change===0?"neutral":change>0?"positive":"negative";
      return <Link className={styles.mapTile} key={company.symbol} href={"/stocks/"+encodeURIComponent(company.symbol)} data-tone={trend} title={quote?company.name+" · Alpaca IEX · "+quote.asOf:company.name+" · Current-session quote unavailable"} style={{backgroundColor:`color-mix(in srgb, var(--heat-color) ${change===undefined?8:Math.round(25+50*Math.abs(change)/max)}%, var(--panel))`}}>
        <div className={styles.tileHeading}><strong>{company.symbol}</strong><CompanyLogo symbol={company.symbol} size={24}/></div><span className={styles.mapName}>#{index+1} · {company.name}</span><span className={styles.mapChange}>{change===undefined?"Unavailable":`${change>0?"+":""}${change.toFixed(2)}%`}</span>
      </Link>;
    })}</div>:<p className={styles.mapEmpty}>No ranked research profiles available.</p>}
  </div>;
}
