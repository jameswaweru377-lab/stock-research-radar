/**
 * Luna scorecard: did the events Luna chose to review actually move the stock?
 * For each reviewed ticker it compares the close before the event with the close
 * five sessions later, minus SPY over the same dates. It grades Luna's choice of
 * events, not the wording of its notes, and it is not a forecast.
 */
export type DailyClose={date:string;close:number};
export type ScoredReview={key:string;symbols:string[];publishedAt:string;headline?:string;source?:string;kind?:string};
export type ScoreKind='news'|'sec'|'shortlist';
export type GradedRow={key:string;symbol:string;kind:ScoreKind;headline:string;eventDate:string;excess:number;moved:boolean};
export type Scorecard={
 reviews:number;observations:number;graded:number;pending:number;noData:number;moved:number;movedShare:number|null;
 medianAbsExcess:number|null;baselineShare:number|null;baselineWindows:number;
 byKind:Record<ScoreKind,{graded:number;moved:number}>;recent:GradedRow[];
 sessions:number;thresholdPoints:number;
};
export type ScorecardResult={status:'ready'|'disabled'|'unavailable';history?:'full'|'recent';scorecard?:Scorecard;asOf?:string};

export const SESSIONS=5,THRESHOLD=5;
const nyDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'});
export const eventDate=(iso:string)=>{const t=Date.parse(iso);return Number.isFinite(t)?nyDate.format(new Date(t)):null;};
const kindOf=(r:ScoredReview):ScoreKind=>r.kind==='verification'?'shortlist':r.source==='SEC EDGAR current report'?'sec':'news';
const round=(n:number)=>Math.round(n*100)/100;
const pct=(a:number,b:number)=>(b/a-1)*100;

function windowExcess(stock:DailyClose[],spy:Map<string,number>,base:number,sessions:number){
 const start=stock[base],end=stock[base+sessions];if(!start||!end)return null;
 const s0=spy.get(start.date),s1=spy.get(end.date);if(s0===undefined||s1===undefined||s0<=0||start.close<=0)return null;
 return pct(start.close,end.close)-pct(s0,s1);
}

export function gradeLunaReviews(reviews:ScoredReview[],bars:Record<string,DailyClose[]>,sessions=SESSIONS,threshold=THRESHOLD):Scorecard{
 const spy=new Map((bars.SPY??[]).map(b=>[b.date,b.close]));
 const seen=new Set<string>(),rows:GradedRow[]=[];
 let observations=0,pending=0,noData=0;
 const unique=reviews.filter(r=>r&&r.source!=='why-moving'&&typeof r.key==='string'&&Array.isArray(r.symbols)&&!seen.has(r.key)&&(seen.add(r.key),true));
 for(const r of unique){
  const day=eventDate(r.publishedAt);if(!day)continue;
  for(const symbol of r.symbols.slice(0,5)){
   if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol)||symbol==='SPY')continue;
   observations++;
   const stock=bars[symbol];
   if(!stock?.length||!spy.size){noData++;continue;}
   let base=-1;for(let i=0;i<stock.length;i++)if(stock[i].date<day)base=i;else break;
   if(base<0){noData++;continue;}
   if(base+sessions>=stock.length){pending++;continue;}
   const excess=windowExcess(stock,spy,base,sessions);
   if(excess===null){noData++;continue;}
   rows.push({key:r.key,symbol,kind:kindOf(r),headline:(r.headline??'').slice(0,160),eventDate:day,excess:round(excess),moved:Math.abs(excess)>=threshold});
  }
 }
 // Baseline: every five-session window of the same stocks over the same period.
 let windows=0,baseMoved=0;
 for(const [symbol,stock] of Object.entries(bars)){
  if(symbol==='SPY')continue;
  for(let i=0;i+sessions<stock.length;i++){const x=windowExcess(stock,spy,i,sessions);if(x===null)continue;windows++;if(Math.abs(x)>=threshold)baseMoved++;}
 }
 const abs=rows.map(r=>Math.abs(r.excess)).sort((a,b)=>a-b);
 const median=abs.length?(abs.length%2?abs[(abs.length-1)/2]:(abs[abs.length/2-1]+abs[abs.length/2])/2):null;
 const byKind:Scorecard['byKind']={news:{graded:0,moved:0},sec:{graded:0,moved:0},shortlist:{graded:0,moved:0}};
 for(const r of rows){byKind[r.kind].graded++;if(r.moved)byKind[r.kind].moved++;}
 const moved=rows.filter(r=>r.moved).length;
 return {reviews:unique.length,observations,graded:rows.length,pending,noData,moved,movedShare:rows.length?round(moved/rows.length*100):null,
  medianAbsExcess:median===null?null:round(median),baselineShare:windows?round(baseMoved/windows*100):null,baselineWindows:windows,
  byKind,recent:[...rows].sort((a,b)=>b.eventDate.localeCompare(a.eventDate)).slice(0,10),sessions,thresholdPoints:threshold};
}
