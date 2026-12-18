import { RESEARCH_POOL_LIMIT } from "./research-capacity";
import { hasNewsCoverage } from "./news-scope";
/** Prospective audit only: never reconstruct an old score from present fundamentals or news. */
import { priorNySessionCandidate, reportSessionDecision } from "./daily-report";
import type { ClosePoint, PerformanceEvidence, StudioSnapshot } from "./types";

const DAY = 86_400_000;
const MINUTE = 60_000;
const SOURCE = "Alpaca IEX daily" as const;
const RUBRIC = "five-factor-v1" as const;
export type ScoreRubric = "five-factor-v1" | "durable-v2.2";
export const DURABLE_SCORE_ARCHIVE_RETAINED_SESSIONS = 220;
export const DURABLE_SCORE_HORIZONS = [1,5,30,90,180] as const;
export const SCORE_ARCHIVE_MAX_COMPANIES = RESEARCH_POOL_LIMIT;
export const SCORE_ARCHIVE_MAX_RECORDS = 128;
// The RPC retains the latest 90 records; this bound is not a guaranteed 90 day history.
export const SCORE_ARCHIVE_RETAINED_SESSIONS = 90;
export const SCORE_COVERAGE_TARGETS = Object.freeze({measured:100,captureSessions:20,symbols:5,highBand:20,lowerBands:20});
const nyDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" });
const dataAge = 120 * MINUTE;
const snapshotAge = 15 * MINUTE;
type RankStatus = "researched" | "under-review" | "insufficient";
type ArchiveCompany = Readonly<{
  symbol: string;
  status: RankStatus;
  score: number | null;
  close: number | null;
  priceRetrievedAt: string | null;
  fundamentalAsOf: string | null;
  fundamentalRetrievedAt: string | null;
}>;

export type ScoreArchive = Readonly<{
  version: 1;
  rubric: ScoreRubric;
  session: string;
  generatedAt: string;
  capturedAt: string;
  source: typeof SOURCE;
  adjustmentMethod: "split";
  benchmarkClose: number;
  benchmarkRetrievedAt: string;
  newsStatus: "ok" | "unavailable";
  newsRetrievedAt: string | null;
  companies: readonly ArchiveCompany[];
}>;

const day = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v;
const time = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(v) && Number.isFinite(Date.parse(v)) && new Date(v).toISOString() === (v.includes(".") ? v : v.replace("Z",".000Z"));
const price = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v > 0 && v <= 1e9;
const score = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= 100;
const symbol = (v: unknown): v is string => typeof v === "string" && /^[A-Z][A-Z0-9.-]{0,9}$/.test(v) && v !== "SPY";
const rankStatus = (v: unknown): v is RankStatus => v==="researched" || v==="under-review" || v==="insufficient";
const weekday = (v: string) => ![0,6].includes(new Date(v+"T00:00:00Z").getUTCDay());
const keys = (v: unknown, expected: string[]): v is Record<string,unknown> => typeof v==="object" && v!==null && !Array.isArray(v) && Object.keys(v).length===expected.length && expected.every(k=>Object.hasOwn(v,k));
const timely = (v: unknown, before: number, maxAge: number): v is string => time(v) && Date.parse(v)<=before && before-Date.parse(v)<=maxAge;
const priorWeekday = (now: Date) => {
  let d=new Date(Date.parse(nyDay.format(now))-DAY);
  while (!weekday(d.toISOString().slice(0,10))) d=new Date(d.getTime()-DAY);
  return d.toISOString().slice(0,10);
};

function validPoints(p: PerformanceEvidence): boolean {
  return Array.isArray(p.points) && p.points.length>0 && p.points.length<=280
    && p.points.every((item,i)=>day(item?.date) && weekday(item.date) && price(item.close) && (i===0 || item.date>p.points[i-1].date))
    && p.points.at(-1)?.date===p.asOf && p.points.at(-1)?.close===p.latestClose;
}

function validPriceEvidence(p: PerformanceEvidence, expectedSymbol: string, session: string, generated: number, observed: number) {
  return p.symbol===expectedSymbol && (p.status==="ok" || p.status==="partial") && p.source===SOURCE && p.adjustmentMethod==="split"
    && p.asOf===session && price(p.latestClose) && timely(p.retrievedAt,generated,dataAge)
    && timely(p.retrievedAt,observed,dataAge) && nyDay.format(new Date(p.retrievedAt!))>session && validPoints(p);
}

/** Fixed schema, exact timestamp ordering, no private rows or arbitrary narrative. */
export function validateScoreArchive(value: unknown, rubric:ScoreRubric=RUBRIC): ScoreArchive | null {
  if (!keys(value,["version","rubric","session","generatedAt","capturedAt","source","adjustmentMethod","benchmarkClose","benchmarkRetrievedAt","newsStatus","newsRetrievedAt","companies"]) ||
      value.version!==1 || value.rubric!==rubric || value.source!==SOURCE || value.adjustmentMethod!=="split" ||
      !day(value.session) || !weekday(value.session) || !time(value.generatedAt) || !time(value.capturedAt) ||
      !price(value.benchmarkClose) || !time(value.benchmarkRetrievedAt) ||
      (value.newsStatus!=="ok" && value.newsStatus!=="unavailable") || !(value.newsRetrievedAt===null || time(value.newsRetrievedAt)) ||
      !Array.isArray(value.companies) || !value.companies.length || value.companies.length>SCORE_ARCHIVE_MAX_COMPANIES) return null;
  const generated=Date.parse(value.generatedAt), captured=Date.parse(value.capturedAt);
  if (priorNySessionCandidate(new Date(captured))!==value.session || nyDay.format(new Date(generated))!==nyDay.format(new Date(captured)) ||
      !timely(value.generatedAt,captured,snapshotAge) || !timely(value.benchmarkRetrievedAt,generated,dataAge) ||
      !timely(value.benchmarkRetrievedAt,captured,dataAge) || nyDay.format(new Date(value.benchmarkRetrievedAt))<=value.session ||
      (value.newsRetrievedAt!==null && Date.parse(value.newsRetrievedAt)>generated) ||
      (value.newsStatus==="ok" && !timely(value.newsRetrievedAt,captured,snapshotAge))) return null;
  const companies:ArchiveCompany[]=[];
  const seen=new Set<string>();
  for (const row of value.companies as unknown[]) {
    if (!keys(row,["symbol","status","score","close","priceRetrievedAt","fundamentalAsOf","fundamentalRetrievedAt"]) ||
      !symbol(row.symbol) || seen.has(row.symbol) || !rankStatus(row.status) ||
      !(row.score===null || score(row.score)) || !(row.close===null || price(row.close)) ||
      !(row.priceRetrievedAt===null || time(row.priceRetrievedAt)) || !(row.fundamentalAsOf===null || day(row.fundamentalAsOf)) ||
      !(row.fundamentalRetrievedAt===null || time(row.fundamentalRetrievedAt))) return null;
    if ((row.close===null)!==(row.priceRetrievedAt===null) ||
        (row.priceRetrievedAt!==null && (!timely(row.priceRetrievedAt,generated,dataAge) || !timely(row.priceRetrievedAt,captured,dataAge) || nyDay.format(new Date(row.priceRetrievedAt))<=value.session)) ||
        (row.fundamentalAsOf===null)!==(row.fundamentalRetrievedAt===null) ||
        (row.fundamentalAsOf!==null && row.fundamentalAsOf>value.session) ||
        (row.fundamentalRetrievedAt!==null && !timely(row.fundamentalRetrievedAt,generated,DAY)) ||
        (row.status==="researched" ? row.score===null || row.close===null || row.fundamentalAsOf===null || value.newsStatus!=="ok" : row.score!==null)) return null;
    seen.add(row.symbol);
    companies.push(Object.freeze({ symbol:row.symbol,status:row.status,score:row.score,close:row.close,priceRetrievedAt:row.priceRetrievedAt,
      fundamentalAsOf:row.fundamentalAsOf,fundamentalRetrievedAt:row.fundamentalRetrievedAt }));
  }
  return Object.freeze({ version:1,rubric,session:value.session,generatedAt:value.generatedAt,capturedAt:value.capturedAt,
    source:SOURCE,adjustmentMethod:"split",benchmarkClose:value.benchmarkClose,benchmarkRetrievedAt:value.benchmarkRetrievedAt,
    newsStatus:value.newsStatus,newsRetrievedAt:value.newsRetrievedAt,companies:Object.freeze(companies) });
}

export function captureScoreArchive(snapshot: StudioSnapshot, capturedAt = new Date(), rubric:ScoreRubric=RUBRIC): ScoreArchive | null {
  // The existing RPC only accepts five-factor-v1 observations. Never mix durable-v2 scores into that archive.
  if (rubric===RUBRIC && (snapshot.modelVersion==="durable-v2" || snapshot.modelVersion==="durable-v2.1" || snapshot.modelVersion==="durable-v2.2" || snapshot.companies.some(c=>c.methodology?.version==="durable-v2" || c.methodology?.version==="durable-v2.1" || c.methodology?.version==="durable-v2.2"))) return null;
  if(rubric==="durable-v2.2" && (snapshot.modelVersion!==rubric || snapshot.companies.some(c=>c.status==="researched" && c.methodology?.version!==rubric))) return null;
  if (!Number.isFinite(capturedAt.getTime()) || !timely(snapshot.generatedAt,capturedAt.getTime(),snapshotAge) ||
      snapshot.liveExecution!==false || !snapshot.companies.length || snapshot.companies.length>SCORE_ARCHIVE_MAX_COMPANIES) return null;
  const decision=reportSessionDecision(snapshot,capturedAt);
  if (decision.status!=="eligible") return null;
  const session=decision.session, generated=Date.parse(snapshot.generatedAt), captured=capturedAt.getTime(), bench=snapshot.market.performance;
  if (!validPriceEvidence(bench,"SPY",session,generated,captured)) return null;
  const newsRetrievedAt=time(snapshot.news.retrievedAt) && Date.parse(snapshot.news.retrievedAt)<=generated ? snapshot.news.retrievedAt : null;
  const newsFresh=snapshot.news.status==="ok" && timely(newsRetrievedAt,captured,snapshotAge);
  const companies=snapshot.companies.map(c=>{
    const p=c.performance, f=c.fundamentals;
    const priced=validPriceEvidence(p,c.symbol,session,generated,captured);
    const fundamental=f.symbol===c.symbol && f.status==="ok" && day(f.asOf) && f.asOf<=session && timely(f.retrievedAt,generated,DAY);
    const matched=priced && p.status==="ok" && bench.status==="ok" &&
      [p.returns["1y"],bench.returns["1y"],p.volatility,bench.volatility].every(v=>typeof v==="number"&&Number.isFinite(v)) &&
      (p.volatility??-1)>=0 && (bench.volatility??0)>0;
    const scoresComplete=[f.financialScore,f.growthScore,f.valuationScore].every(v=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=100);
    const review=c.status==="under-review" || snapshot.news.items.some(item=>item.material&&item.symbols.includes(c.symbol));
    const ranked=c.status==="researched" && !review && score(c.score) && matched && fundamental && scoresComplete && newsFresh && hasNewsCoverage(snapshot.news,c.symbol,!!c.discovery);
    return { symbol:c.symbol,status:ranked?"researched":review?"under-review":"insufficient",
      score:ranked?c.score:null,close:priced?p.latestClose:null,priceRetrievedAt:priced?p.retrievedAt:null,
      fundamentalAsOf:fundamental?f.asOf:null,fundamentalRetrievedAt:fundamental?f.retrievedAt:null };
  });
  return validateScoreArchive({version:1,rubric,session,generatedAt:snapshot.generatedAt,capturedAt:capturedAt.toISOString(),source:SOURCE,
    adjustmentMethod:"split",benchmarkClose:bench.latestClose,benchmarkRetrievedAt:bench.retrievedAt,newsStatus:newsFresh?"ok":"unavailable",newsRetrievedAt,companies},rubric);
}

const HORIZONS=[5,20] as const;
const BANDS=["0-49","50-74","75-100"] as const;
type Band=typeof BANDS[number];
type Outcome={ session:string; symbol:string; score:number; priceReturn:number; benchmarkReturn:number; excess:number };
type Aggregate = { count:number; meanReturn:number|null; meanBenchmarkReturn:number|null; meanExcessReturn:number|null; positiveExcessCount:number };
export type ScoreHorizonResult = Aggregate & {
  sessions: 1|5|20|30|90|180;
  matured:number;
  pending:number;
  unavailable:number;
  distinctCaptureSessions:number;
  distinctSymbols:number;
  sampleStatus:"insufficient"|"descriptive-threshold-met";
  bands: (Aggregate & { band:Band; archived:number; pending:number; unavailable:number })[];
};
type CaptureCoverage = {
  firstSession:string|null;
  lastSession:string|null;
  weekdaysInRange:number;
  weekdaysWithoutCapture:number;
  distinctSymbols:number;
  distinctScoredSymbols:number;
  newsAvailableSessions:number;
  underReviewObservations:number;
  insufficientObservations:number;
};
export type ScoreValidationResult = {
  version:1;
  rubric:ScoreRubric;
  status:"pending"|"descriptive-only"|"unavailable";
  archiveCount:number;
  invalidArchives:number;
  firstCapturedAt:string|null;
  lastCapturedAt:string|null;
  scoredObservations:number;
  unscoredObservations:number;
  captureCoverage:CaptureCoverage;
  priceEvidence:"available"|"unavailable"|"not-needed";
  priceAsOf:string|null;
  priceRetrievedAt:string|null;
  horizons:ScoreHorizonResult[];
  compositeValidated:false;
  liveExecution:false;
};

/** Calendar proxy across retained captures only. It cannot identify a missed exchange session. */
export function archiveWeekdaySpan(first:string|null,last:string|null):number {
  if(!day(first)||!day(last)||!weekday(first)||!weekday(last)||first>last)return 0;
  const days=(Date.parse(last)-Date.parse(first))/DAY+1;
  const fullWeeks=Math.floor(days/7);
  let total=5*fullWeeks;
  for(let i=0;i<days%7;i++) {
    const date=new Date(Date.parse(first)+i*DAY).getUTCDay();
    if(date!==0&&date!==6)total++;
  }
  return total;
}
function captureCoverage(archives:ScoreArchive[]):CaptureCoverage {
  const firstSession=archives[0]?.session??null, lastSession=archives.at(-1)?.session??null;
  const weekdaysInRange=archiveWeekdaySpan(firstSession,lastSession);
  const companies=archives.flatMap(a=>a.companies);
  return {
    firstSession,lastSession,weekdaysInRange,weekdaysWithoutCapture:weekdaysInRange-archives.length,
    distinctSymbols:new Set(companies.map(c=>c.symbol)).size,
    distinctScoredSymbols:new Set(companies.filter(c=>c.score!==null).map(c=>c.symbol)).size,
    newsAvailableSessions:archives.filter(a=>a.newsStatus==="ok").length,
    underReviewObservations:companies.filter(c=>c.status==="under-review").length,
    insufficientObservations:companies.filter(c=>c.status==="insufficient").length,
  };
}
/** An evidence-coverage threshold, not a test of investment performance. */
export function meetsScoreCoverage(h:Pick<ScoreHorizonResult,"count"|"distinctCaptureSessions"|"distinctSymbols">&{bands:readonly {count:number}[]}):boolean {
  return h.count>=SCORE_COVERAGE_TARGETS.measured && h.distinctCaptureSessions>=SCORE_COVERAGE_TARGETS.captureSessions &&
    h.distinctSymbols>=SCORE_COVERAGE_TARGETS.symbols && h.bands[2].count>=SCORE_COVERAGE_TARGETS.highBand &&
    h.bands[0].count+h.bands[1].count>=SCORE_COVERAGE_TARGETS.lowerBands;
}
function bandOf(n:number):Band {return n>=75?"75-100":n>=50?"50-74":"0-49";}
function aggregate(outcomes:Outcome[]):Aggregate {
  const count=outcomes.length;
  return {
    count,
    meanReturn:count?outcomes.reduce((sum,row)=>sum+row.priceReturn,0)/count:null,
    meanBenchmarkReturn:count?outcomes.reduce((sum,row)=>sum+row.benchmarkReturn,0)/count:null,
    meanExcessReturn:count?outcomes.reduce((sum,row)=>sum+row.excess,0)/count:null,
    positiveExcessCount:outcomes.filter(row=>row.excess>0).length,
  };
}
const validGap=(a:string,b:string)=>Date.parse(b)-Date.parse(a)<=4*DAY;
function completeWindow(points:ClosePoint[], first:number,last:number) {
  return points.slice(first,last+1).every((p,i)=>i===0 || validGap(points[first+i-1].date,p.date));
}
function returns(start:number,end:number) {
  const n=(end/start-1)*100;
  // Fail closed for malformed/extreme arithmetic; do not clamp or invent a result.
  return Number.isFinite(n)&&n>=-100&&n<=1e6?n:null;
}

/** Deliberately descriptive only. Returns use no current score, news or fundamentals.
 * The first eligible close is strictly after the NY capture date, not the already-known
 * reference close. Both endpoint prices come from one later split-adjusted vintage. */
export function evaluateScoreArchives(records:readonly unknown[], later:StudioSnapshot|null, now=new Date(),rubric:ScoreRubric=RUBRIC, additionalPrices:Readonly<Record<string,PerformanceEvidence>>={}):ScoreValidationResult {
  const candidates=records.length<=(rubric===RUBRIC?SCORE_ARCHIVE_MAX_RECORDS:DURABLE_SCORE_ARCHIVE_RETAINED_SESSIONS)?records.map(r=>validateScoreArchive(r,rubric)):[];
  const dates=new Map<string,number>();
  for(const a of candidates)if(a)dates.set(a.session,(dates.get(a.session)??0)+1);
  const archives=candidates.filter((a):a is ScoreArchive=>Boolean(a && dates.get(a.session)===1 && Date.parse(a.capturedAt)<=now.getTime()))
    .sort((a,b)=>a.session.localeCompare(b.session));
  const invalidArchives=records.length-archives.length;
  const scoredObservations=archives.reduce((count,a)=>count+a.companies.filter(c=>c.score!==null).length,0);
  const unscoredObservations=archives.reduce((count,a)=>count+a.companies.filter(c=>c.score===null).length,0);
  const benchmark=later?.market.performance, generated=later?Date.parse(later.generatedAt):NaN;
  const benchmarkCurrent=benchmark && later && scoredObservations>0 && Number.isFinite(now.getTime()) && timely(later.generatedAt,now.getTime(),snapshotAge) &&
    later.market.benchmark==="SPY" && validPriceEvidence(benchmark,"SPY",priorWeekday(now),generated,now.getTime());
  const companyMap=new Map<string,PerformanceEvidence|null>();
  for(const c of later?.companies.slice(0,SCORE_ARCHIVE_MAX_COMPANIES)??[]) companyMap.set(c.symbol,companyMap.has(c.symbol)?null:c.performance);
  if(rubric==="durable-v2.2") for(const [symbol,p] of Object.entries(additionalPrices).slice(0,12)) if(!companyMap.has(symbol)) companyMap.set(symbol,p);
  const benchmarkPoints=benchmarkCurrent?benchmark.points:[];
  const byDay=new Map(benchmarkPoints.map((p,i)=>[p.date,i]));
  const horizons=(rubric===RUBRIC?HORIZONS:DURABLE_SCORE_HORIZONS).map(sessions=>{
    const counts:Record<Band,{archived:number;pending:number;unavailable:number}>={
      "0-49":{archived:0,pending:0,unavailable:0},"50-74":{archived:0,pending:0,unavailable:0},"75-100":{archived:0,pending:0,unavailable:0}
    };
    const tally=(rows: readonly (ArchiveCompany & {score:number})[],field:"archived"|"pending"|"unavailable")=>{
      for(const c of rows) counts[bandOf(c.score)][field]++;
    };
    const outcomes:Outcome[]=[];
    for(const a of archives) {
      const scored=a.companies.filter((c):c is ArchiveCompany & {score:number}=>c.score!==null);
      if(!scored.length)continue;
      tally(scored,"archived");
      if(!benchmarkCurrent){tally(scored,"unavailable");continue;}
      const captureDay=nyDay.format(new Date(a.capturedAt));
      const origin=byDay.get(a.session);
      if(origin===undefined){tally(scored,"unavailable");continue;}
      const entry=benchmarkPoints.findIndex(p=>p.date>captureDay);
      if(entry===-1){tally(scored,"pending");continue;}
      if(entry<=origin || !completeWindow(benchmarkPoints,origin,entry)){tally(scored,"unavailable");continue;}
      const exit=entry+sessions;
      if(exit>=benchmarkPoints.length){tally(scored,"pending");continue;}
      if(!completeWindow(benchmarkPoints,entry,exit) || Date.parse(benchmark.retrievedAt!)<=Date.parse(a.capturedAt)){tally(scored,"unavailable");continue;}
      const bs=benchmarkPoints[entry], be=benchmarkPoints[exit], benchReturn=returns(bs.close,be.close);
      for(const c of scored){
        const p=companyMap.get(c.symbol);
        if(!p || benchReturn===null || !validPriceEvidence(p,c.symbol,benchmark.asOf!,Object.hasOwn(additionalPrices,c.symbol)&&!later?.companies.some(company=>company.symbol===c.symbol)?now.getTime():generated,now.getTime()) ||
            Date.parse(p.retrievedAt!)<=Date.parse(a.capturedAt)){tally([c],"unavailable");continue;}
        const start=p.points.findIndex(point=>point.date===bs.date);
        const matching=start>=0 && benchmarkPoints.slice(entry,exit+1).every((point,i)=>p.points[start+i]?.date===point.date);
        if(!matching){tally([c],"unavailable");continue;}
        const priceReturn=returns(p.points[start].close,p.points[start+sessions].close);
        if(priceReturn===null){tally([c],"unavailable");continue;}
        outcomes.push({session:a.session,symbol:c.symbol,score:c.score,priceReturn,benchmarkReturn:benchReturn,excess:priceReturn-benchReturn});
      }
    }
    const all=aggregate(outcomes), distinctCaptureSessions=new Set(outcomes.map(o=>o.session)).size, distinctSymbols=new Set(outcomes.map(o=>o.symbol)).size;
    const bands=BANDS.map(band=>({band,...counts[band],...aggregate(outcomes.filter(o=>bandOf(o.score)===band))}));
    const pending=bands.reduce((sum,b)=>sum+b.pending,0), unavailable=bands.reduce((sum,b)=>sum+b.unavailable,0);
    const sampleStatus=meetsScoreCoverage({count:all.count,distinctCaptureSessions,distinctSymbols,bands})?"descriptive-threshold-met" as const:"insufficient" as const;
    return {sessions,...all,matured:all.count,pending,unavailable,distinctCaptureSessions,distinctSymbols,sampleStatus,bands};
  });
  const matured=horizons.some(h=>h.matured>0), pending=horizons.some(h=>h.pending>0);
  return {version:1,rubric,status:matured?"descriptive-only":pending||(!scoredObservations&&archives.length>0)||records.length===0?"pending":"unavailable",
    archiveCount:archives.length,invalidArchives,firstCapturedAt:archives[0]?.capturedAt??null,lastCapturedAt:archives.at(-1)?.capturedAt??null,
    scoredObservations,unscoredObservations,captureCoverage:captureCoverage(archives),
    priceEvidence:scoredObservations===0?"not-needed":benchmarkCurrent?"available":"unavailable",
    priceAsOf:benchmarkCurrent?benchmark.asOf:null,priceRetrievedAt:benchmarkCurrent?benchmark.retrievedAt:null,horizons,compositeValidated:false,liveExecution:false};
}
