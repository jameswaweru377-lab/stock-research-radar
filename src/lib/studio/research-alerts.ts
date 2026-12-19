/** Browser-only consent-gated comparison of compact public research metadata. No network, orders or push. */
export const researchAlertsStorageKey = "radar.research-change-alerts.v1";
export const researchAlertsChangeEvent = "radar:research-change-alerts";
const MAX_AGE = 15 * 60_000;
const BASELINE_MAX_AGE = 7 * 24 * 60 * 60_000;
const NEWS_MAX_BACKFILL = 60 * 60_000;
const MAX_ALERTS = 40;
const MAX_COMPANIES = 64;
const MAX_NEWS = 200;
const MAX_SEEN = 512;
const MAX_BYTES = 96_000;
const HOLD = 20 * 60_000; // a status change is listed only once it has lasted this long
const rankingStatuses = ["researched", "under-review", "insufficient"] as const;
const pricingStatuses = ["ok", "partial", "stale", "unavailable"] as const;
const fundamentalsStatuses = ["ok", "partial", "unavailable"] as const;
const marketRegimes = ["Bullish trend", "Bearish trend", "Sideways market", "High volatility", "Crisis conditions", "Unavailable"] as const;
const newsStatuses = ["ok", "unavailable"] as const;
const categories = ["earnings", "leadership", "regulatory", "corporate", "market", "other"] as const;
type RankingStatus = typeof rankingStatuses[number];
type PricingStatus = typeof pricingStatuses[number];
type FundamentalsStatus = typeof fundamentalsStatuses[number];
type MarketRegime = typeof marketRegimes[number];
type NewsStatus = typeof newsStatuses[number];
type Category = typeof categories[number];
type StorageLike = Pick<Storage, "getItem" | "setItem">;
type Company = { symbol: string; ranking: RankingStatus; pricing: PricingStatus; fundamentals: FundamentalsStatus };
type Material = { id: string; symbol: string; publishedAt: string; category: Category };
type Pending = Record<string, { value: string; since: string }>;
type Baseline = { generatedAt: string; market: { regime: MarketRegime; pricing: PricingStatus }; companies: Company[]; pending?: Pending; news: { status: NewsStatus; retrievedAt: string | null; watermark: string; seen: string[] } };
type AlertBase = { id: string; observedAt: string };
export type ResearchAlert = AlertBase & (
  | { kind: "material"; symbol: string; eventId: string; publishedAt: string; category: Category }
  | { kind: "ranking"; symbol: string; before: RankingStatus; after: RankingStatus }
  | { kind: "pricing"; symbol: string; before: PricingStatus; after: PricingStatus }
  | { kind: "fundamentals"; symbol: string; before: FundamentalsStatus; after: FundamentalsStatus }
  | { kind: "regime"; symbol: "SPY"; before: MarketRegime; after: MarketRegime }
  | { kind: "news"; symbol: null; before: NewsStatus; after: NewsStatus }
);
type Saved = { version: 1; enabled: boolean; baseline: Baseline | null; alerts: ResearchAlert[] };
export type ResearchAlertsState = Saved & { status: "ready" | "invalid" | "unavailable" };
export type Observation = { status: "off" | "unavailable" | "rejected" | "unchanged" | "baseline" | "compared"; added: number };

const record = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const oneOf = <T extends string>(value: unknown, options: readonly T[]): value is T => typeof value === "string" && options.includes(value as T);
const ticker = (value: unknown): value is string => typeof value === "string" && /^[A-Z][A-Z0-9.-]{0,9}$/.test(value);
const eventId = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(value);
const seenKey = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{1,80}:[A-Z][A-Z0-9.-]{0,9}$/.test(value);
const time = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === (value.includes(".") ? value : value.replace("Z", ".000Z"));
const day = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && time(value + "T00:00:00Z");
const iso = (value: string) => new Date(value).toISOString();
const ms = (value: string) => Date.parse(value);
const empty = (status: ResearchAlertsState["status"] = "ready"): ResearchAlertsState => ({ version: 1, enabled: false, baseline: null, alerts: [], status });
const bounded = <T>(items: T[], max: number) => items.slice(0, max);

function company(value: unknown): Company | null {
  if (!record(value) || !ticker(value.symbol) || !oneOf(value.ranking, rankingStatuses) || !oneOf(value.pricing, pricingStatuses) || !oneOf(value.fundamentals, fundamentalsStatuses)) return null;
  return {symbol:value.symbol,ranking:value.ranking,pricing:value.pricing,fundamentals:value.fundamentals};
}

function validateBaseline(value: unknown): Baseline | null {
  if (!record(value) || !time(value.generatedAt) || !record(value.market) || !oneOf(value.market.regime, marketRegimes) || !oneOf(value.market.pricing, pricingStatuses) ||
      !Array.isArray(value.companies) || value.companies.length < 1 || value.companies.length > MAX_COMPANIES || !record(value.news)) return null;
  const companies = value.companies.map(company);
  if (companies.some(c=>c===null) || new Set(companies.map(c=>c?.symbol)).size!==companies.length) return null;
  const pending:Pending={};
  for (const [key,p] of record(value.pending)?Object.entries(value.pending):[]) if (record(p) && typeof p.value==="string" && p.value.length<=40 && time(p.since)) pending[key]={value:p.value,since:iso(p.since)};
  const n=value.news;
  if (!oneOf(n.status,newsStatuses) || !(n.retrievedAt===null || time(n.retrievedAt) && ms(n.retrievedAt)<=ms(value.generatedAt)) || !time(n.watermark) || ms(n.watermark)>ms(value.generatedAt) ||
      !Array.isArray(n.seen) || n.seen.length>MAX_SEEN || !n.seen.every(seenKey) || new Set(n.seen).size!==n.seen.length || n.status==="ok" && n.retrievedAt===null) return null;
  return {generatedAt:iso(value.generatedAt),market:{regime:value.market.regime,pricing:value.market.pricing},companies:companies as Company[],pending,news:{status:n.status,retrievedAt:n.retrievedAt===null?null:iso(n.retrievedAt),watermark:iso(n.watermark),seen:n.seen}};
}
function alertIdentifier(value: Omit<Extract<ResearchAlert,{kind:"material"}>,"id"> | Omit<Exclude<ResearchAlert,{kind:"material"}>,"id">) {
  return value.kind === "material" ? `material:${value.eventId}:${value.symbol}` : `${value.kind}:${value.symbol??"feed"}:${value.observedAt}`;
}
function validateAlert(value: unknown): ResearchAlert | null {
  if (!record(value) || !time(value.observedAt) || typeof value.id!=="string") return null;
  const observedAt=iso(value.observedAt);
  let a: Omit<Extract<ResearchAlert,{kind:"material"}>,"id"> | Omit<Exclude<ResearchAlert,{kind:"material"}>,"id">;
  if(value.kind==="material" && ticker(value.symbol) && eventId(value.eventId) && time(value.publishedAt) && ms(value.publishedAt)<=ms(observedAt) && oneOf(value.category,categories)) a={kind:"material",observedAt,symbol:value.symbol,eventId:value.eventId,publishedAt:iso(value.publishedAt),category:value.category};
  else if(value.kind==="ranking" && ticker(value.symbol) && oneOf(value.before,rankingStatuses) && oneOf(value.after,rankingStatuses) && value.before!==value.after) a={kind:"ranking",observedAt,symbol:value.symbol,before:value.before,after:value.after};
  else if(value.kind==="pricing" && ticker(value.symbol) && oneOf(value.before,pricingStatuses) && oneOf(value.after,pricingStatuses) && value.before!==value.after) a={kind:"pricing",observedAt,symbol:value.symbol,before:value.before,after:value.after};
  else if(value.kind==="fundamentals" && ticker(value.symbol) && oneOf(value.before,fundamentalsStatuses) && oneOf(value.after,fundamentalsStatuses) && value.before!==value.after) a={kind:"fundamentals",observedAt,symbol:value.symbol,before:value.before,after:value.after};
  else if(value.kind==="regime" && value.symbol==="SPY" && oneOf(value.before,marketRegimes) && oneOf(value.after,marketRegimes) && value.before!==value.after) a={kind:"regime",observedAt,symbol:"SPY",before:value.before,after:value.after};
  else if(value.kind==="news" && value.symbol===null && oneOf(value.before,newsStatuses) && oneOf(value.after,newsStatuses) && value.before!==value.after) a={kind:"news",observedAt,symbol:null,before:value.before,after:value.after};
  else return null;
  const id=alertIdentifier(a);
  return id===value.id?{...a,id} as ResearchAlert:null;
}

export function readResearchAlerts(storage?: StorageLike): ResearchAlertsState {
  try {
    const raw=(storage??window.localStorage).getItem(researchAlertsStorageKey);
    if(raw===null)return empty();
    if(raw.length>MAX_BYTES)return empty("invalid");
    const value:unknown=JSON.parse(raw);
    if(!record(value)||value.version!==1||typeof value.enabled!=="boolean"||!Array.isArray(value.alerts)||value.alerts.length>MAX_ALERTS)return empty("invalid");
    const alerts=value.alerts.map(validateAlert);
    const baseline=value.baseline===null?null:validateBaseline(value.baseline);
    if((value.baseline!==null&&!baseline)||(!value.enabled&&baseline)||alerts.some(a=>a===null)||new Set(alerts.map(a=>a?.id)).size!==alerts.length)return empty("invalid");
    return {version:1,enabled:value.enabled,baseline,alerts:alerts as ResearchAlert[],status:"ready"};
  } catch(error){return empty(error instanceof SyntaxError?"invalid":"unavailable");}
}
function write(state: Saved, storage?: StorageLike) {
  try {
    const text=JSON.stringify({version:1,enabled:state.enabled,baseline:state.baseline,alerts:state.alerts});
    if(text.length>MAX_BYTES)return false;
    (storage??window.localStorage).setItem(researchAlertsStorageKey,text);
    if(!storage)window.dispatchEvent(new Event(researchAlertsChangeEvent));
    return true;
  }catch{return false;}
}
export function setResearchAlertsEnabled(enabled:boolean,storage?:StorageLike) {
  const state=readResearchAlerts(storage);
  if(state.status!=="ready"||typeof enabled!=="boolean")return false;
  if(state.enabled===enabled)return true;
  return write({...state,enabled,baseline:null},storage);
}
export function clearResearchAlerts(storage?:StorageLike) {
  const state=readResearchAlerts(storage);
  if(state.status!=="ready")return false;
  return write({...state,alerts:[]},storage);
}
export function removeResearchAlert(id:string,storage?:StorageLike) {
  const state=readResearchAlerts(storage);
  if(state.status!=="ready")return false;
  return write({...state,alerts:state.alerts.filter(a=>a.id!==id)},storage);
}
// shortcut: read marks live in their own key and are never pruned (ids are small); upgrade if the list grows.
export const researchReadStorageKey="radar.research-change-alerts.read.v1";
export function readResearchReadIds(storage?:StorageLike):string[] {
  try{const v:unknown=JSON.parse((storage??window.localStorage).getItem(researchReadStorageKey)??"[]");return Array.isArray(v)?v.filter((x):x is string=>typeof x==="string"):[];}catch{return [];}
}
export function markResearchAlertsRead(ids:string[],storage?:StorageLike) {
  try{(storage??window.localStorage).setItem(researchReadStorageKey,JSON.stringify([...new Set([...readResearchReadIds(storage),...ids])]));if(!storage)window.dispatchEvent(new Event(researchAlertsChangeEvent));return true;}catch{return false;}
}
/** Explicit user recovery; never overwrite invalid storage from a background/automatic observation. */
export function resetResearchAlerts(storage?: StorageLike) { return write(empty(),storage); }

function evidence(value:unknown,symbol:string,generatedAt:string,kind:"pricing"|"fundamentals"): PricingStatus|FundamentalsStatus|null {
  if(!record(value)||value.symbol!==symbol||!oneOf(value.status,kind==="pricing"?pricingStatuses:fundamentalsStatuses)||
      !(value.retrievedAt===null||time(value.retrievedAt)&&ms(value.retrievedAt)<=ms(generatedAt))||!(value.asOf===null||day(value.asOf)&&value.asOf<=generatedAt.slice(0,10)))return null;
  if(value.status==="ok" && (value.retrievedAt===null||value.asOf===null))return null;
  if(kind==="pricing"&&(value.status==="ok"||value.status==="partial")&&(value.adjustmentMethod!=="split"||typeof value.latestClose!=="number"||!Number.isFinite(value.latestClose)||value.latestClose<=0||value.asOf===null||value.retrievedAt===null))return null;
  return value.status;
}
/** Validates only facts used here, then discards all raw content, scores, prices, notes and portfolio data. */
function compactSnapshot(value:unknown,now:Date):{baseline:Baseline;material:Material[]}|null {
  if(!record(value)||value.liveExecution!==false||!time(value.generatedAt)||!Number.isFinite(now.getTime())||ms(value.generatedAt)>now.getTime()+5000||now.getTime()-ms(value.generatedAt)>MAX_AGE||!record(value.market)||value.market.benchmark!=="SPY"||!oneOf(value.market.regime,marketRegimes)||!record(value.news)||!Array.isArray(value.companies)||!value.companies.length||value.companies.length>MAX_COMPANIES)return null;
  const generatedAt=iso(value.generatedAt);
  const marketPricing=evidence(value.market.performance,"SPY",generatedAt,"pricing") as PricingStatus|null;
  if(!marketPricing||value.market.regime!=="Unavailable"&&marketPricing!=="ok")return null;
  const companies:Company[]=[];
  for(const raw of value.companies){
    if(!record(raw)||!ticker(raw.symbol)||raw.symbol==="SPY"||!oneOf(raw.status,rankingStatuses)||companies.some(c=>c.symbol===raw.symbol))return null;
    const pricing=evidence(raw.performance,raw.symbol,generatedAt,"pricing") as PricingStatus|null;
    const fundamentals=evidence(raw.fundamentals,raw.symbol,generatedAt,"fundamentals") as FundamentalsStatus|null;
    if(!pricing||!fundamentals||raw.status==="researched"&&(typeof raw.score!=="number"||!Number.isFinite(raw.score)||raw.score<0||raw.score>100||pricing!=="ok"||fundamentals!=="ok")||raw.status!=="researched"&&raw.score!==null)return null;
    companies.push({symbol:raw.symbol,ranking:raw.status,pricing,fundamentals});
  }
  const n=value.news;
  if(!oneOf(n.status,newsStatuses)||!(n.retrievedAt===null||time(n.retrievedAt)&&ms(n.retrievedAt)<=ms(generatedAt))||!Array.isArray(n.items)||n.items.length>MAX_NEWS||n.status==="ok"&&n.retrievedAt===null)return null;
  const current=n.status==="ok"&&typeof n.retrievedAt==="string"&&now.getTime()-ms(n.retrievedAt)<=MAX_AGE;
  const seen=new Set<string>(); const ids=new Set<string>(); const material:Material[]=[];
  let watermark=ms(generatedAt)-NEWS_MAX_BACKFILL;
  if(current){
    for(const item of n.items){
      if(!record(item)||!eventId(item.id)||ids.has(item.id)||!time(item.publishedAt)||ms(item.publishedAt)>ms(generatedAt)||typeof item.material!=="boolean"||!oneOf(item.category,categories)||!Array.isArray(item.symbols)||item.symbols.length>MAX_COMPANIES||!item.symbols.every(ticker)||new Set(item.symbols).size!==item.symbols.length||
        !Array.isArray(item.unconfirmedSymbols)||item.unconfirmedSymbols.length>item.symbols.length||!item.unconfirmedSymbols.every(s=>ticker(s)&&(item.symbols as unknown[]).includes(s)))return null;
      ids.add(item.id);watermark=Math.max(watermark,ms(item.publishedAt));
      for(const symbol of item.symbols){
        if(!item.material||item.unconfirmedSymbols.includes(symbol)||!companies.some(c=>c.symbol===symbol))continue;
        seen.add(`${item.id}:${symbol}`);material.push({id:item.id,symbol,publishedAt:iso(item.publishedAt),category:item.category});
      }
    }
  }
  return {baseline:{generatedAt,market:{regime:value.market.regime,pricing:marketPricing},companies:companies.sort((a,b)=>a.symbol.localeCompare(b.symbol)),news:{status:current?"ok":"unavailable",retrievedAt:n.retrievedAt===null?null:iso(n.retrievedAt),watermark:new Date(watermark).toISOString(),seen:bounded([...seen],MAX_SEEN)}},material};
}

export function observeResearchSnapshot(value:unknown,now=new Date(),storage?:StorageLike):Observation {
  const state=readResearchAlerts(storage);
  if(state.status!=="ready")return {status:"unavailable",added:0};
  if(!state.enabled)return {status:"off",added:0};
  const next=compactSnapshot(value,now);
  if(!next)return {status:"rejected",added:0};
  const previous=state.baseline;
  const b=next.baseline;
  if(previous&&b.generatedAt<=previous.generatedAt)return {status:"unchanged",added:0};
  if(!previous||ms(b.generatedAt)-ms(previous.generatedAt)>BASELINE_MAX_AGE)return {status:write({...state,baseline:b},storage)?"baseline":"unavailable",added:0};
  const alerts:ResearchAlert[]=[];
  function add(item: Omit<Extract<ResearchAlert,{kind:"material"}>,"id"> | Omit<Exclude<ResearchAlert,{kind:"material"}>,"id">) { alerts.push({...item,id:alertIdentifier(item)} as ResearchAlert); }
  const observedAt=b.generatedAt;
  if(previous.news.status==="ok"&&b.news.status==="ok"&&b.news.retrievedAt&&previous.news.retrievedAt&&b.news.retrievedAt>previous.news.retrievedAt){
    const priorSeen=new Set(previous.news.seen);
    const threshold=Math.max(ms(previous.news.watermark),ms(previous.generatedAt)-NEWS_MAX_BACKFILL);
    for(const m of next.material.sort((a,b)=>b.publishedAt.localeCompare(a.publishedAt))){
      if(!priorSeen.has(`${m.id}:${m.symbol}`)&&ms(m.publishedAt)>threshold)add({kind:"material",symbol:m.symbol,eventId:m.id,publishedAt:m.publishedAt,category:m.category,observedAt});
    }
  }
  // A changed status is kept aside until a later check, HOLD or more afterwards, still shows it.
  // Until then the earlier value stays as the comparison point, so a flip that reverses says nothing.
  const pending:Pending={};
  function held(key:string,value:string){
    const was=previous!.pending?.[key],since=was?.value===value?was.since:observedAt;
    if(ms(observedAt)-ms(since)>=HOLD)return true;
    pending[key]={value,since};return false;
  }
  if(b.market.regime!==previous.market.regime){
    if(held("regime",b.market.regime))add({kind:"regime",symbol:"SPY",before:previous.market.regime,after:b.market.regime,observedAt});
    else b.market.regime=previous.market.regime;
  }
  for(const c of b.companies){
    const old=previous.companies.find(o=>o.symbol===c.symbol);
    if(!old)continue;
    // Research score eligible <-> insufficient flips with data coverage on every run; only a score paused for an event review is worth an alert.
    if(c.ranking!==old.ranking&&(c.ranking==="under-review"||old.ranking==="under-review")){
      if(held(c.symbol,c.ranking))add({kind:"ranking",symbol:c.symbol,before:old.ranking,after:c.ranking,observedAt});
      else c.ranking=old.ranking;
    }
    // shortcut: no alerts for price-history or financial-evidence availability (Unavailable/Partial/Available); it flips with data loading, not with the company.
  }
  if(previous.news.status==="ok"&&b.news.status==="ok"){
    b.news.seen=bounded([...new Set([...b.news.seen,...previous.news.seen])],MAX_SEEN);
    if(previous.news.watermark>b.news.watermark)b.news.watermark=previous.news.watermark;
  }
  b.pending=pending;
  const known=new Set(state.alerts.map(a=>a.id));
  const fresh=bounded(alerts.filter(a=>!known.has(a.id)),MAX_ALERTS);
  const saved=write({...state,baseline:b,alerts:bounded([...fresh,...state.alerts],MAX_ALERTS)},storage);
  return {status:saved?"compared":"unavailable",added:saved?fresh.length:0};
}

export function describeResearchAlert(a:ResearchAlert):{title:string;detail:string;source:string;attention:boolean;href:string} {
  if(a.kind==="material")return {title:`${a.symbol}: possible ${a.category} development`,detail:"A newly reported, issuer-correlated item was flagged for review. Verify the underlying report; this is not independent event confirmation or a trade signal.",source:"Alpaca News",attention:true,href:"/developments"};
  if(a.kind==="regime")return {title:"Broad-market classification changed",detail:`${a.before} → ${a.after}. Based on the available SPY daily evidence, not a forecast.`,source:"Alpaca IEX · Research classification",attention:a.after==="Unavailable"||a.after==="Crisis conditions"||a.after==="High volatility",href:"/market-analysis"};
  const labels={ok:"Available",partial:"Partial",stale:"Stale",unavailable:"Unavailable",researched:"Research score eligible", "under-review":"Needs event review",insufficient:"Insufficient evidence"};
  if(a.kind==="news")return {title:"News feed coverage changed",detail:`${labels[a.before]} → ${labels[a.after]}. Unavailable coverage does not mean no events occurred.`,source:"Alpaca News",attention:a.after!=="ok",href:"/developments"};
  if(a.kind==="ranking")return {title:`${a.symbol}: research status changed`,detail:`${labels[a.before]} → ${labels[a.after]}. Review the evidence and cautions; this is not an investment recommendation.`,source:"Research evidence gates",attention:a.after!=="researched",href:`/stocks/${a.symbol}`};
  return {title:`${a.symbol}: ${a.kind==="pricing"?"price history":"financial evidence"} changed`,detail:`${labels[a.before]} → ${labels[a.after]}. Missing or partial coverage is not a price movement.`,source:a.kind==="pricing"?"Alpaca IEX daily":"SEC EDGAR",attention:a.after!=="ok",href:`/stocks/${a.symbol}`};
}
