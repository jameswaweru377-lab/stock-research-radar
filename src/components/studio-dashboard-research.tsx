"use client";
import {useState,useEffect} from "react";
import Link from "next/link";
import {useCurrency} from "./currency";
import {CompanyLogo} from "./company-logo";
import {useSessionQuotes} from "./use-session-quotes";
import {dayLabel,timestamp,pct,tone,SectionTitle,Chip,Empty,More} from "./studio-dashboard-ui";
import {isStudioSnapshot as isSnapshot} from "../lib/studio/validate-snapshot";
import {expireStudioRankings} from "../lib/studio/refresh-policy";
import type {CompanyResearch} from "../lib/studio/types";
import type {SessionQuote} from "../lib/market/session-quote";
import styles from "./studio-dashboard.module.css";
import layout from "./overview-layout.module.css";

/** Rank only supported, scored research; material flags and incomplete evidence never participate. */
export function sortResearchEvidence(companies: CompanyResearch[]) {
  const ranked = companies.filter(company => company.status === "researched" && company.performance.status === "ok" && company.fundamentals.status === "ok" && company.score !== null && Number.isFinite(company.score) && company.score >= 0 && company.score <= 100)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.symbol.localeCompare(b.symbol));
  const rankedSymbols = new Set(ranked.map(company => company.symbol));
  const attention = companies.filter(company => !rankedSymbols.has(company.symbol)).sort((a, b) => Number(b.status === "under-review") - Number(a.status === "under-review") || a.symbol.localeCompare(b.symbol));
  return { ranked, attention };
}
function ResearchRow({ company, ranked, rank, quote, sessionOpen }: { company: CompanyResearch; ranked: boolean; rank?:number; quote?:SessionQuote; sessionOpen:boolean }) {
  const {format} = useCurrency();
  const health=company.fundamentals.financialHealth;
  const healthTone=health==="Strong"||health==="Healthy"?"positive":health==="Weak"?"negative":health==="Mixed"?"caution":"neutral";
  const note=ranked?company.reasons[0]:company.cautions[0];
  const performance = company.performance;
  const technicals = performance.technicals;
  const historical = !sessionOpen && performance.status !== "unavailable" && performance.asOf;
  const change = quote?.changePercent ?? (historical ? performance.returns["1d"] : null);
  const price = quote?.price ?? (historical ? performance.latestClose : null);
  const displayedAt = quote?.asOf ?? (historical || null);
  const quoteSource = quote?.feed === "delayed_sip" ? "15-min delayed" : quote?.feed === "overnight" ? "Overnight" : "Live";
  return <tr aria-label={`Research profile ${company.symbol}`}>
    <td>{ranked ? rank : "—"}</td>
    <td><Link className={styles.compactTicker} href={`/stocks/${company.symbol}`} title={ranked?`Rank ${rank} · ${company.score}/100`:company.status==="under-review"?"Under review":"Evidence incomplete"}><CompanyLogo symbol={company.symbol} size={20}/><strong>{company.symbol}</strong></Link></td>
    <td title={company.name} className={styles.compactText}>{ranked?company.name:<Link href={`/stocks/${company.symbol}`}>{company.name}</Link>}</td>
    <td title={quote ? timestamp(quote.asOf)+" · "+quoteSource : displayedAt ? dayLabel(displayedAt) : undefined}>{price === null ? "N/A" : format(price)}</td>
    <td data-tone={tone(change)} title={(quote?timestamp(quote.asOf)+" · "+quoteSource:historical?"Completed daily price · "+performance.source:"Current-session price unavailable")+"; Last session: "+pct(performance.returns["1d"])+" · "+dayLabel(performance.asOf)}><strong>{change === null ? "N/A" : pct(change)}</strong></td>
    <td title={technicals?.asOf ?? undefined}>{technicals?.rsi14?.toFixed(1) ?? "—"}</td>
    <td><Chip kind={healthTone}>{health}</Chip></td>
    <td>{company.methodology?.confidence ?? "—"}</td>
    {ranked&&<><td className={styles.compactText} title={note??"Evidence unavailable"}>{note??"Evidence unavailable"}</td>
    <td><Link href={`/stocks/${company.symbol}`} aria-label={`View research ${company.symbol}`}>↗</Link></td></>}
  </tr>;
}
function CompactResearchTable({companies,quotes,ranked,sessionOpen}:{companies:CompanyResearch[];quotes:Record<string,SessionQuote>;ranked:boolean;sessionOpen:boolean}){
  return <div className={styles.compactTableWrap}><table className={styles.compactTable}><thead><tr>{["#","Symbol","Name","Price","Change %","RSI (14)","Financial Health","Evidence confidence",...(ranked?["Research Note",""]:[])].map((label,i)=><th key={i} scope="col">{label}</th>)}</tr></thead><tbody>{companies.map((company,index)=><ResearchRow key={company.symbol} company={company} ranked={ranked} rank={index+1} quote={sessionOpen && quotes[company.symbol]?.status !== "stale" && (quotes[company.symbol]?.session === "regular" || !quotes[company.symbol]?.session) ? quotes[company.symbol] : undefined} sessionOpen={sessionOpen}/>)}</tbody></table></div>;
}
export function Shortlist({ companies, quotes={}, sessionOpen }: { companies: CompanyResearch[]; quotes?:Record<string,SessionQuote>; sessionOpen:boolean }) {
  const { ranked } = sortResearchEvidence(companies);
  if(!ranked.length)return <p className={styles.source}>No ranked research yet. <More href="/screener">Open screener</More></p>;
  return <section className={styles.shortlist} aria-labelledby="studio-shortlist">
    <div className={styles.sectionHeading}><SectionTitle id="studio-shortlist" icon="target">Research Shortlist</SectionTitle><More href="/screener">View all</More></div>
    {ranked.length>0&&<CompactResearchTable companies={ranked} quotes={quotes} sessionOpen={sessionOpen} ranked/>}
  </section>;
}

export function FullResearchShortlist({ companies, sessionOpen }: { companies?: CompanyResearch[]; sessionOpen: boolean }) {
  const [reading, setReading] = useState<CompanyResearch[] | null | undefined>(companies);
  useEffect(() => {
    if (companies) return;
    const controller = new AbortController();
    void fetch("/api/studio", { signal: controller.signal, cache: "no-store" })
      .then(response => response.ok ? response.json() : null)
      .then(data => { if (!controller.signal.aborted) setReading(isSnapshot(data) ? expireStudioRankings(data, Date.now()).companies : null); })
      .catch(() => { if (!controller.signal.aborted) setReading(null); });
    return () => controller.abort();
  }, [companies]);
  const records = reading ?? [];
  const { ranked, attention } = sortResearchEvidence(records);
  const quotes = useSessionQuotes(records.map(company => company.symbol));
  return <section className="panel terminal-content-card" aria-labelledby="full-shortlist">
    <h2 id="full-shortlist">Companies we have studied closely</h2>
    {ranked.length ? <CompactResearchTable companies={ranked} quotes={quotes} sessionOpen={sessionOpen} ranked/> :
      <p className="muted text-sm">{reading === undefined ? "Loading research…" : reading === null ? "Research data unavailable." : "No ranked companies yet."}</p>}
    {attention.length>0&&<details className={styles.unrankedProfiles} id="unranked-research"><summary>Unranked companies ({attention.length})</summary>
      <CompactResearchTable companies={attention} quotes={quotes} sessionOpen={sessionOpen} ranked={false}/>
    </details>}
    <details className={styles.detailNotes}><summary>Methodology &amp; coverage</summary>
      <p className={styles.source}>Ranks reflect the available financial, trend and risk evidence. <Link href="/methodology">Research methodology</Link> · <Link href="/market-discovery">Screening coverage</Link></p>
    </details>
  </section>;
}
export function NeedsAttention({ companies }: { companies: CompanyResearch[] }) {
  const { attention } = sortResearchEvidence(companies);
  const company = attention[0];
  return <section className={layout.card} aria-labelledby="studio-attention">
    <div className={layout.head}><SectionTitle id="studio-attention" icon="alert" warning>Needs attention</SectionTitle>{attention.length > 1 && <span className={styles.source}>{attention.length} companies</span>}</div>
    {company ? <div className={layout.body}>
      <div className={styles.attentionCompany}><Link href={`/stocks/${company.symbol}`} className={styles.companyMark} data-color="slate" aria-label={`Research ${company.symbol}`}><CompanyLogo symbol={company.symbol} size={33}/></Link><div><Link href={`/stocks/${company.symbol}`} className={styles.attentionName}>{company.name}</Link><p>{company.symbol} · {company.industry}</p></div><Chip kind={company.status === "under-review" ? "caution" : "neutral"}>{company.status === "under-review" ? "Under review" : "Incomplete"}</Chip></div>
      <p className={styles.source}><strong>Evidence</strong> · {company.cautions[0] ?? company.reasons[0] ?? "Not enough verified evidence to score."}</p>
    </div> : <Empty>{companies.length ? "No review flags identified." : "Review data unavailable."}</Empty>}
  </section>;
}
export function ScoreComparison({ companies }: { companies: CompanyResearch[] }) {
  const { ranked } = sortResearchEvidence(companies);
  if(!ranked.length)return null;
  return <section className={`${styles.panel} ${styles.comparison}`} aria-labelledby="studio-comparison">
    <SectionTitle id="studio-comparison" icon="bars">How companies compare</SectionTitle>
    <p className={styles.description}>Research scores (0–100)</p><p className={styles.description}>Not validated: these scores describe what was observed, and have not been shown to predict returns. See the Strategy Lab audit.</p>
    {ranked.length ? <div className={styles.comparisonBody}><ol className={styles.scoreList}>{ranked.slice(0, 5).map(company => <li key={company.symbol}><Link href={`/stocks/${company.symbol}`} title={company.name}><CompanyLogo symbol={company.symbol} size={22}/><span>{company.name}</span></Link><div className={styles.scoreTrack} role="img" aria-label={`${company.score} out of 100`}><span style={{ width: `${company.score}%` }}/></div><strong>{Math.round(company.score ?? 0)}</strong></li>)}</ol></div> : <Empty>No comparable scores available.</Empty>}
  </section>;
}
export type TopRanked={symbol:string;price:number|null;position:number;name?:string;score?:number;monthReturn?:number|null;snapshotDate?:string;factor?:string|null};
export function TopRankedCard({rows}:{rows:TopRanked[]}){
  const {format}=useCurrency();
  return <section className={layout.card} aria-label="Top ranked this month">
    <div className={layout.head}><h2>Top ranked this month</h2><Link href="/ranked?view=companies">See all →</Link></div>
    {rows.length?<ol className={layout.rows}>{rows.map(row=><li key={row.symbol}><Link className="radar-reference-ranked-symbol" href={"/stocks/"+encodeURIComponent(row.symbol)}><span>{row.position}.</span><CompanyLogo symbol={row.symbol} size={22}/><b>{row.symbol}</b></Link><strong>{row.price===null?"—":format(row.price)}</strong></li>)}</ol>:<p className={layout.note}>Ranked list unavailable right now.</p>}
    <p className={layout.note}>Last close. Not a buy or sell signal.</p>
  </section>;
}
