import type {Metadata} from "next";
import Link from "next/link";
import {cookies} from "next/headers";
import {PageCover} from "../../components/page-cover";
import {NewsMonitorPreference} from "../../components/news-monitor";
import {accessCookie,ownerFor,privateEnabled} from "../../lib/private-session";
import {readNewsUsage} from "../../lib/studio/news-usage.server";
import {usageCount,type UsageSnapshot,type UsageSource,type UsageMetric} from "../../lib/studio/news-usage";
import styles from "./news.module.css";

export const dynamic="force-dynamic";
export const metadata:Metadata={title:"News",robots:{index:false,follow:false}};
const number=new Intl.NumberFormat("en-KE");
const stamp=new Intl.DateTimeFormat("en-KE",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"short"});
const format=(v:number|null)=>v===null?"—":number.format(v);
const count=(s:UsageSnapshot|null,source:UsageSource,metric:UsageMetric)=>s?usageCount(s,source,metric):null;

function Metric({label,value,note}:{label:string;value:number|null;note?:string}){
 return <div className={styles.metric}><span>{label}</span><strong>{format(value)}</strong>{note&&<small>{note}</small>}</div>;
}
function Provider({snapshot,source,title,description}:{snapshot:UsageSnapshot|null;source:"alpaca"|"finnhub";title:string;description:string}){
 const examined=count(snapshot,source,"examined"),retained=count(snapshot,source,"retained");
 return <section className={styles.card}>
  <div className={styles.cardHead}><div><h2>{title}</h2><p>{description}</p></div><span className={styles.tag}>Provider</span></div>
  <div className={styles.providerGrid}>
   <Metric label="Requests attempted" value={count(snapshot,source,"requests")}/>
   <Metric label="Known cache reuse" value={count(snapshot,source,"cacheHits")}/>
   <Metric label="News rows examined" value={examined}/>
   <Metric label="Rows retained" value={retained}/>
   <Metric label="Not retained" value={examined===null||retained===null?null:Math.max(0,examined-retained)}/>
   <Metric label="Failed requests" value={count(snapshot,source,"errors")}/>
   <Metric label="Provider rate limits" value={count(snapshot,source,"rateLimited")}/>
   {source==="finnhub"&&<Metric label="Blocked by quota gate" value={count(snapshot,source,"quotaBlocked")}/>}
  </div>
  <p className={styles.small}>Not retained includes invalid rows, duplicates, age and feed caps. These are observed adapter counts, not unique articles.</p>
 </section>;
}
function Screening({snapshot,source,title}:{snapshot:UsageSnapshot|null;source:"today"|"stock";title:string}){
 const screened=count(snapshot,source,"screened"),eligible=count(snapshot,source,"eligible");
 return <section className={styles.card}>
  <div className={styles.cardHead}><h2>{title}</h2><span className={styles.tag}>Relevance</span></div>
  <div className={styles.providerGrid}>
   <Metric label="Evaluations" value={count(snapshot,source,"evaluations")}/>
   <Metric label="Headlines screened" value={screened}/>
   <Metric label="Eligible" value={eligible}/>
   <Metric label="Filtered out" value={screened===null||eligible===null?null:Math.max(0,screened-eligible)}/>
   <Metric label="Selected reports" value={count(snapshot,source,"displayed")}/>
   <Metric label="Finnhub skipped" value={count(snapshot,source,"fallbackSkipped")}/>
   <Metric label="Finnhub lookups" value={count(snapshot,source,"fallbackChecked")}/>
   {source==="today"&&<Metric label="Pool cache reuse" value={count(snapshot,source,"cacheHits")}/>}
  </div>
 </section>;
}
function History({snapshot}:{snapshot:UsageSnapshot}){
 const days=Array.from({length:7},(_,i)=>new Date(Date.parse(snapshot.day)-(6-i)*86400000).toISOString().slice(0,10));
 return <section className={styles.card}><h2>Last 7 UTC days</h2><p className={styles.small}>Recorded upstream news attempts only. Days without telemetry are not treated as zero.</p>
  <div className={styles.history}><table><thead><tr><th scope="col">UTC date</th><th scope="col">Alpaca</th><th scope="col">Finnhub</th><th scope="col">Finnhub skipped*</th></tr></thead><tbody>
   {days.map(day=>{
    const a=usageCount(snapshot,"alpaca","requests",day),b=usageCount(snapshot,"finnhub","requests",day),t=usageCount(snapshot,"today","fallbackSkipped",day),s=usageCount(snapshot,"stock","fallbackSkipped",day);
    return <tr key={day}><th scope="row">{day}</th><td>{format(a)}</td><td>{format(b)}</td><td>{format(t===null&&s===null?null:(t??0)+(s??0))}</td></tr>;
   })}
  </tbody></table></div><p className={styles.small}>*Lookup decisions, not a measured number of API calls saved.</p>
 </section>;
}
export default async function NewsPage(){
 // Explicit owner check even if this page is reached outside the normal proxy.
 const allowed=privateEnabled()&&await ownerFor((await cookies()).get(accessCookie)?.value).catch(()=>null);
 if(!allowed)return <section className="d-stack"><h1>News</h1><p>Owner sign-in is required to view news usage.</p><Link href="/login">Sign in</Link></section>;
 const snapshot=await readNewsUsage();
 const q=snapshot?.finnhub;
 const remaining=q?Math.max(0,q.dayLimit-q.dayUsed):null;
 const filled=q?100*q.dayUsed/q.dayLimit:0;
 return <section className="d-stack d-tight">
  <PageCover kind="tech" shape="map" title="News" lede="News usage, relevance and refresh settings."/>
  <div className={styles.wrap}>
   <div className={styles.status} role="status"><strong>{snapshot?"Recorded usage · "+snapshot.day+" UTC":"Usage unavailable"}</strong><span>{snapshot?"Checked "+stamp.format(new Date(snapshot.asOf))+" EAT · resets at 03:00 EAT":"The monitoring store could not be read. No live provider calls were made."}</span><form action="/news" method="get"><button type="submit" className="control">Refresh</button></form></div>
   <div className={styles.grid}>
    <section className={styles.quota}>
     <div className={styles.cardHead}><div><h2>Finnhub daily quota</h2><p>Shared with calendar and company data.</p></div><span className={styles.tag}>100 / day</span></div>
     <div className={styles.big}>{format(remaining)}<small> shared permits remaining</small></div>
     {q&&<><progress aria-label="Shared Finnhub daily quota used" value={filled} max={100}/><div className={styles.split}><span>{q.dayUsed} of {q.dayLimit} used</span><span>{q.minuteUsed} of {q.minuteLimit} this minute</span></div></>}
     <p className={styles.small}>Application reservations, not the provider's account balance. Local fallback permits during database outages and other apps may not be reflected.</p>
    </section>
    <section className={styles.card}>
     <div className={styles.cardHead}><h2>Fallback policy</h2><span className={styles.tag}>Alpaca first</span></div>
     <div className={styles.providerGrid}><Metric label="Today skipped Finnhub" value={count(snapshot,"today","fallbackSkipped")}/><Metric label="Stock pages skipped Finnhub" value={count(snapshot,"stock","fallbackSkipped")}/></div>
     <p className={styles.small}>Finnhub is checked when primary coverage is insufficient. Skipped lookups do not necessarily equal avoided upstream calls because the secondary cache may already contain results.</p>
    </section>
    <Provider snapshot={snapshot} source="alpaca" title="Alpaca" description="App Worker news adapter"/>
    <Provider snapshot={snapshot} source="finnhub" title="Finnhub" description="Company and market news only"/>
    <Screening snapshot={snapshot} source="today" title="Today · Top Story"/>
    <Screening snapshot={snapshot} source="stock" title="Stock News & Why moving"/>
   </div>
   {snapshot&&<History snapshot={snapshot}/>}
   <section className={styles.card}>
    <h2>News settings</h2>
    <NewsMonitorPreference/>
    <div className={styles.policy}><div><strong>Today</strong><span>10 min regular / extended session · 30 min closed</span></div><div><strong>Stock News & Why moving</strong><span>Shared 5-minute primary cache · secondary only when needed</span></div><div><strong>Research monitor</strong><span>One-minute minimum while relevant pages are visible; backs off on failures.</span></div></div>
    <div className={styles.links}><Link href="/developments" prefetch={false} className="d-btn" data-soft>Latest developments</Link><Link href="/notifications/settings" prefetch={false} className="d-btn" data-soft>Alert settings</Link><Link href="/account" prefetch={false} className="d-btn" data-soft>AI & research settings</Link></div>
   </section>
   <p className={styles.small}>Coverage: app Worker news adapters and headline screening only. Framework-cache hits, the separate listings enrichment Worker and external API activity are not included. Counters are best-effort, start on deployment and are aggregated without storing article content or symbols. The quota is read separately from the existing shared counter. No news APIs are queried by opening this page.</p>
  </div>
 </section>;
}
