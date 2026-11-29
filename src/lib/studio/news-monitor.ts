import { hasNewsCoverage, validNewsScope, baselineNewsSymbols } from "./news-scope";
import { deriveStudioSnapshot } from "./snapshot-logic";
import type { NewsEvidence, NewsItem, StudioSnapshot } from "./types";

/** Browser-visible polling only, independent of the slower research snapshot. */
export const MIN_NEWS_INTERVAL = 60_000;
const MAX_NEWS_AGE = 3 * MIN_NEWS_INTERVAL;
const REVIEW_WINDOW = 72 * 60 * MIN_NEWS_INTERVAL;
const REQUEST_TIMEOUT = 12_000;
const allowed = new Set(baselineNewsSymbols);

export type MonitorReading = {
  state: "waiting" | "checking" | "paused" | "ready" | "failed";
  checkedAt: number | null;
  news: NewsEvidence | null;
  /** Retain one latest material report per issuer across capped pages. */
  holds: Record<string, NewsItem>;
};
export const initialMonitorReading: MonitorReading = {state:"waiting",checkedAt:null,news:null,holds:{}};

const noEvidence = (): NewsEvidence => ({
  status:"unavailable", source:"Alpaca News", retrievedAt:null, items:[],
  reason:"The monitoring check could not complete. Previous scores require a fresh evidence check.",
});

/** Cached retrieval time is not the browser attempt time. Fail closed on a
 * delayed cache refresh, preserving possible events rather than clearing them. */
export function updateMonitorReading(previous:MonitorReading, news:NewsEvidence|null, checkedAt:number):MonitorReading {
  const date = news?.retrievedAt ? Date.parse(news.retrievedAt) : NaN;
  const current = news?.status==="ok" && Number.isFinite(date) && date<=checkedAt+60_000 && checkedAt-date<=MAX_NEWS_AGE;
  const result:NewsEvidence = news
    ? current ? news : {...news,status:"unavailable",reason:news.status==="ok" ? "The cached retrieval timestamp is stale or invalid; scores require a fresh check." : news.reason}
    : noEvidence();
  const holds:Record<string,NewsItem> = {};
  for(const [symbol,event] of Object.entries(previous.holds)) {
    if(/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol)&&event.symbols.includes(symbol)&&checkedAt-Date.parse(event.publishedAt)<=REVIEW_WINDOW) holds[symbol]=event;
  }
  for(const event of result.items) {
    const published=Date.parse(event.publishedAt);
    if(!event.material || !Number.isFinite(published) || published>checkedAt+60_000 || checkedAt-published>REVIEW_WINDOW) continue;
    for(const symbol of event.symbols) {
      if((allowed.has(symbol)||result.coveredSymbols?.includes(symbol)) && (!holds[symbol] || published>=Date.parse(holds[symbol].publishedAt))) holds[symbol]=event;
    }
  }
  return {state:current?"ready":"failed", checkedAt, news:result, holds};
}

/** Presentation-only overlay: only suppress existing scores, never create
 * rankings, alter the calculation rubric, or capture a validation observation. */
export function applyNewsMonitor(snapshot:StudioSnapshot, reading:MonitorReading):StudioSnapshot {
  if(!reading.news || reading.checkedAt===null) return snapshot;
  const originalRetrieved=Date.parse(snapshot.news.retrievedAt??"");
  const checkedRetrieved=Date.parse(reading.news.retrievedAt??"");
  // A newer full snapshot can supersede a failed monitor check; a valid monitor
  // may suppress ranks even when its provider response was served from cache.
  const latestIsMonitor=!Number.isFinite(originalRetrieved) ||
    (reading.news.status==="ok" ? checkedRetrieved>=originalRetrieved : reading.checkedAt>=originalRetrieved);
  const news=latestIsMonitor?reading.news:snapshot.news;
  const staleSnapshot=reading.checkedAt-Date.parse(snapshot.generatedAt)>15*MIN_NEWS_INTERVAL;
  const needsRecheck=news.status!=="ok"||staleSnapshot;
  const companies=snapshot.companies.map(company=>{
    const event=reading.holds[company.symbol];
    if(event) return {...company,status:"under-review" as const,score:null,cautions:[
      "Potential material development"+(event.unconfirmedSymbols?.includes(company.symbol)?" (issuer association unconfirmed)":"")+": "+event.headline+". Ranking paused for verification; price impact is unknown.",
      ...company.cautions,
    ]};
    if ((needsRecheck||!hasNewsCoverage(news,company.symbol,!!company.discovery)) && company.status==="researched") return {...company,status:"insufficient" as const,score:null,cautions:["Research shortlist requires a fresh evidence check. Ranking withheld.",...company.cautions]};
    return company;
  });
  return {...deriveStudioSnapshot(snapshot.market,companies,news,new Date(snapshot.generatedAt)),generatedAt:snapshot.generatedAt,discovery:snapshot.discovery,modelVersion:snapshot.modelVersion};
}

type Throttle = {notBefore:number; failures?:number};
type MonitorOptions = {
  request:(signal:AbortSignal)=>Promise<NewsEvidence|null>;
  publish:(reading:MonitorReading)=>void;
  visible:()=>boolean;
  subscribeVisibility:(callback:()=>void)=>()=>void;
  throttle:Throttle;
  initial?:MonitorReading;
};
/** One in-flight check, bounded timer, cooldown retained on disable/re-enable.
 * Hidden pages abort and do not retry until visible. A failed check backs off. */
export function createNewsMonitor({request,publish,visible,subscribeVisibility,throttle,initial=initialMonitorReading}:MonitorOptions):()=>void {
  let current=initial, active=true;
  let timer:ReturnType<typeof setTimeout>|undefined;
  let attempt:AbortController|undefined;
  let deadline:ReturnType<typeof setTimeout>|undefined;
  const emit=(reading:MonitorReading)=>{current=reading;publish(reading);};
  const clear=()=>{clearTimeout(timer);timer=undefined;};
  const cancel=()=>{
    if(attempt){const previous=attempt;attempt=undefined;clearTimeout(deadline);previous.abort();}
  };
  function schedule(){
    clear();
    if(!active || !visible() || attempt) return;
    timer=setTimeout(run,Math.max(0,throttle.notBefore-Date.now()));
  }
  function finish(controller:AbortController,news:NewsEvidence|null) {
    if(!active||attempt!==controller)return;
    attempt=undefined;
    clearTimeout(deadline);
    if(!visible())return;
    const reading=updateMonitorReading(current,news,Date.now());
    throttle.failures=reading.state==="failed" ? (throttle.failures??0)+1 : 0;
    const nextInterval=reading.state==="failed"?Math.min(5*MIN_NEWS_INTERVAL,MIN_NEWS_INTERVAL*2**Math.min(3,throttle.failures)):MIN_NEWS_INTERVAL;
    throttle.notBefore=Math.max(throttle.notBefore,Date.now()+nextInterval);
    emit(reading);
    schedule();
  }
  function run(){
    if(!active||!visible()||attempt)return;
    if(Date.now()<throttle.notBefore){schedule();return;}
    throttle.notBefore=Date.now()+MIN_NEWS_INTERVAL;
    const controller=new AbortController();
    attempt=controller;
    emit({...current,state:"checking"});
    deadline=setTimeout(()=>{controller.abort();finish(controller,null);},REQUEST_TIMEOUT);
    void Promise.resolve().then(()=>controller.signal.aborted?null:request(controller.signal)).then(result=>finish(controller,result),()=>finish(controller,null));
  }
  function visibilityChanged(){
    clear();
    if(!visible()){cancel();emit({...current,state:"paused"});}
    else{emit({...current,state:"waiting"});schedule();}
  }
  const unsubscribe=subscribeVisibility(visibilityChanged);
  if(visible())schedule();else emit({...current,state:"paused"});
  return ()=>{active=false;clear();cancel();unsubscribe();};
}

const categories = new Set(["earnings","leadership","regulatory","corporate","market","other"]);
/** Same-origin response guard: never accept arbitrary symbols, unexpected
 * categories, malformed timestamps, or executable links from the wire. */
export function isMonitorEvidence(value:unknown):value is NewsEvidence {
  if(!value||typeof value!=="object")return false;
  const news=value as Partial<NewsEvidence>;
  const stamp=(v:unknown)=>typeof v==="string"&&Number.isFinite(Date.parse(v));
  const text=(v:unknown,max:number)=>typeof v==="string"&&v.length<=max;
  if(news.coveredSymbols!==undefined&&!validNewsScope(news.coveredSymbols))return false;
  const scope=new Set(news.coveredSymbols??baselineNewsSymbols);
  const symbols=(v:unknown):v is string[]=>Array.isArray(v)&&v.length<=scope.size&&v.every(s=>typeof s==="string"&&scope.has(s));
  const safeLink=(v:unknown)=>{if(v===null)return true;if(!text(v,2048))return false;try{const u=new URL(v as string);return u.protocol==="https:"&&!u.username&&!u.password&&!u.port;}catch{return false;}};
  return (news.status==="ok"||news.status==="unavailable")&&text(news.source,100)&&
    (news.retrievedAt===null||stamp(news.retrievedAt))&&(news.reason===null||text(news.reason,4000))&&
    Array.isArray(news.items)&&news.items.length<=200&&news.items.every(n=>n&&text(n.id,80)&&text(n.headline,240)&&text(n.summary,220)&&text(n.source,80)&&stamp(n.publishedAt)&&safeLink(n.url)&&symbols(n.symbols)&&n.symbols.length>0&&
      (n.unconfirmedSymbols===undefined||(symbols(n.unconfirmedSymbols)&&n.unconfirmedSymbols.every(s=>n.symbols.includes(s))))&&categories.has(n.category)&&typeof n.material==="boolean");
}
