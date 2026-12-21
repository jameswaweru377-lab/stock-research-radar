/**
 * Live track record of the Ranked list, followed the tested way (docs/TRADING_COSTS_TEST_PREREGISTRATION.md):
 * top 20 equal weight, keep a holding while it stays in the top 40, refill from the top, re-checked at each
 * monthly ranking. Paper portfolio only; prices are daily closes adjusted for splits.
 */
export const TRACK_TOP=20,TRACK_BUFFER=40;

/** One-way trading cost by usual traded value (same model as the trading-costs test). */
export function trackCost(dollars:number|null|undefined){
 const d=dollars??0;
 return (d>=100e6?0.0005:d>=20e6?0.0015:d>=5e6?0.0030:0.0060)+0.0010;
}

/** The buffer rule: holdings still in the top 40 stay (best first), then the best names refill to 20. */
export function chooseHoldings(order:readonly string[],held:readonly string[]):string[]{
 const rank=new Map(order.map((s,i)=>[s,i]));
 const keep=held.filter(s=>(rank.get(s)??Infinity)<TRACK_BUFFER).sort((a,b)=>rank.get(a)!-rank.get(b)!).slice(0,TRACK_TOP);
 const out=[...keep];
 for(const s of order){if(out.length>=TRACK_TOP)break;if(!out.includes(s))out.push(s);}
 return out;
}

/** Which ranking file set a basket. publishedAt is a verified publication receipt, never the build time. */
export type BasketSource={asof:string;generatedAt:string|null;code:string|null;publishedAt:string|null};
export const stampUtc=(iso:string)=>new Date(iso).toLocaleString("en-GB",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit",hourCycle:"h23",timeZone:"UTC"})+" UTC";
export const publication=(publishedAt:string|null|undefined,generatedAt:string|null|undefined)=>publishedAt?"Published "+stampUtc(publishedAt):"Publication time not recorded"+(generatedAt?" (built "+stampUtc(generatedAt)+")":"");

export type IndustrySelection={
 source?:BasketSource;
 selectedTop:readonly string[];
 industryKeys:Readonly<Record<string,string|null|undefined>>;
};
const TRACK_INDUSTRY_CAP=3;

/** Keep top-40 holdings best-first, capped by industry, then fill by list order.
 * Missing industry is ineligible rather than treated as a new industry per ticker. */
export function chooseIndustryHoldings(order:readonly string[],held:readonly string[],selection:IndustrySelection):string[]{
 const retained=new Set(held);
 const counts=new Map<string,number>(),used=new Set<string>(),out:string[]=[];
 const offer=(symbol:string)=>{
  const key=Object.hasOwn(selection.industryKeys,symbol)?selection.industryKeys[symbol]?.trim():null;
  if(!key||used.has(symbol)||out.length>=TRACK_TOP||(counts.get(key)??0)>=TRACK_INDUSTRY_CAP)return;
  counts.set(key,(counts.get(key)??0)+1);used.add(symbol);out.push(symbol);
 };
 if(!held.length){
  const listed=new Set(order);
  for(const s of selection.selectedTop)if(listed.has(s))offer(s);
 }else{
  for(const s of order.slice(0,TRACK_BUFFER))if(retained.has(s))offer(s);
  for(const s of order)offer(s);
 }
 return out;
}

export type Holding={symbol:string;base:number|null};
type MarkSet={closes:Record<string,number|null|undefined>;spy:number|null};
function alignedHoldings(holdings:readonly Holding[],starts?:MarkSet){
 return starts?holdings.map(h=>({...h,base:starts.closes[h.symbol]??null})):holdings;
}
export type TrackPeriod={from:string;to:string;holdings:string[];bought:string[];sold:string[];cost:number;gross:number|null;net:number|null;spy:number|null;
 /** Per holding: return over the period (null = no price; only legacy baskets count this as 0). */ returns:Record<string,number|null>};
export type TrackFile={version:1;startedAt:string;method:string;industryPolicyFrom?:string;
 current:{asof:string;holdings:Holding[];bought:string[];sold:string[];cost:number;spyBase:number|null;
  /** Absent on baskets recorded before provenance was kept. */ source?:BasketSource;
  mtd:{asOf:string|null;gross:number|null;net:number|null;spy:number|null;priced:number}};
 periods:TrackPeriod[];updatedAt:string};

export const TRACK_METHOD="Paper portfolio: Ranked top 20, equal weight, keep while in the top 40, refilled at each monthly ranking; trading costs 0.15–0.70% per trade by liquidity; closing prices adjusted for splits; dividends not included.";

export const INDUSTRY_TRACK_METHOD="Paper portfolio: up to 20 Ranked companies at 5% per slot. Keep eligible top-40 holdings first, then refill by rank. At most 3 per known industry; unknown industries are excluded and unused slots stay in cash. Trading costs 0.15–0.70% per trade by liquidity; closing prices adjusted for splits; dividends not included.";

const policyFields=(asof:string,selection?:IndustrySelection)=>selection?{industryPolicyFrom:asof,method:INDUSTRY_TRACK_METHOD}:{};


/** Turnover cost at a rebalance: sells of dropped holdings and buys of new ones, each 1/20 of the portfolio. */
export function rebalanceCost(previous:readonly string[],next:readonly string[],dollars:Record<string,number|null|undefined>){
 const sold=previous.filter(s=>!next.includes(s)),bought=next.filter(s=>!previous.includes(s));
 const cost=[...sold,...bought].reduce((sum,s)=>sum+trackCost(dollars[s])/TRACK_TOP,0);
 return {sold,bought,cost};
}

/** Start the record at a ranking: buy the top 20. */
export function startTrack(asof:string,order:readonly string[],bases:Record<string,number|null>,spyBase:number|null,dollars:Record<string,number|null|undefined>,now:string,selection?:IndustrySelection):TrackFile{
 const holdings=selection?chooseIndustryHoldings(order,[],selection):chooseHoldings(order,[]);
 const {sold,bought,cost}=rebalanceCost([],holdings,dollars);
 return {version:1,startedAt:asof,method:TRACK_METHOD,...policyFields(asof,selection),periods:[],updatedAt:now,
  current:{asof,source:selection?.source,holdings:holdings.map(symbol=>({symbol,base:bases[symbol]??null})),bought,sold,cost,spyBase,mtd:{asOf:null,gross:null,net:null,spy:null,priced:0}}};
}

const validMark=(v:number|null|undefined):v is number=>typeof v==="number"&&v>0&&Number.isFinite(v);
const change=(base:number|null,last:number|null|undefined,strict:boolean)=>
 strict?(validMark(base)&&validMark(last)?last/base-1:null):(base&&last?last/base-1:null);

/** Capped baskets require complete held-stock marks; only unused slots earn zero. Legacy periods keep their method. */
export function periodReturns(holdings:readonly Holding[],closes:Record<string,number|null|undefined>,strict=false){
 const returns:Record<string,number|null>=Object.fromEntries(holdings.map(h=>[h.symbol,change(h.base,closes[h.symbol],strict)]));
 const slots=strict?TRACK_TOP:holdings.length;
 const gross=strict&&Object.values(returns).some(r=>r===null)?null:(slots?holdings.reduce((sum,h)=>sum+(returns[h.symbol]??0),0)/slots:0);
 return {returns,gross};
}

/** A new ranking arrived: close the current period at its date and open the next one with the buffer rule. */
export function rollTrack(track:TrackFile,asof:string,order:readonly string[],closesAtAsof:Record<string,number|null|undefined>,spyAtAsof:number|null,
 dollars:Record<string,number|null|undefined>,now:string,selection?:IndustrySelection,nextMarks?:MarkSet,periodStarts?:MarkSet):TrackFile{
 if(asof<=track.current.asof)return track;
 const cur=track.current,{returns,gross}=periodReturns(alignedHoldings(cur.holdings,periodStarts),closesAtAsof,!!track.industryPolicyFrom);
 const net=gross===null?null:(1+gross)*(1-cur.cost)-1;
 const spy=change(periodStarts?periodStarts.spy:cur.spyBase,spyAtAsof,!!track.industryPolicyFrom);
 const period:TrackPeriod={from:cur.asof,to:asof,holdings:cur.holdings.map(h=>h.symbol),bought:cur.bought,sold:cur.sold,cost:cur.cost,gross,net,spy,returns};
 const prev=cur.holdings.map(h=>h.symbol),next=selection?chooseIndustryHoldings(order,prev,selection):chooseHoldings(order,prev);
 const {sold,bought,cost}=rebalanceCost(prev,next,dollars);
 return {...track,...(!track.industryPolicyFrom?policyFields(asof,selection):{}),periods:[...track.periods,period],updatedAt:now,
  current:{asof,source:selection?.source,holdings:next.map(symbol=>({symbol,base:(nextMarks?nextMarks.closes:closesAtAsof)[symbol]??null})),bought,sold,cost,spyBase:nextMarks?nextMarks.spy:spyAtAsof,mtd:{asOf:null,gross:null,net:null,spy:null,priced:0}}};
}

/** Month to date from the latest closes. */
export function withMonthToDate(track:TrackFile,latest:Record<string,number|null|undefined>,spyLatest:number|null,asOf:string,periodStarts?:MarkSet):TrackFile{
 const cur=track.current,{returns,gross}=periodReturns(alignedHoldings(cur.holdings,periodStarts),latest,!!track.industryPolicyFrom);
 const priced=Object.values(returns).filter(v=>v!==null).length;
 return {...track,current:{...cur,mtd:{asOf,gross,net:gross===null?null:(1+gross)*(1-cur.cost)-1,spy:change(periodStarts?periodStarts.spy:cur.spyBase,spyLatest,!!track.industryPolicyFrom),priced}}};
}

/** Totals across closed periods plus the month to date: compounded portfolio and SPY. */
export function trackTotals(track:TrackFile){
 const {current,periods}=track;
 const matched=periods.filter(p=>p.net!==null&&p.spy!==null);
 const strict=!!track.industryPolicyFrom;
 const currentIncomplete=current.mtd.asOf!==null&&(current.mtd.net===null||current.mtd.spy===null);
 const incomplete=strict&&(matched.length!==periods.length||currentIncomplete);
 const nets=periods.map(p=>p.net??0),spys=periods.map(p=>p.spy??0);
 if(current.mtd.net!==null){nets.push(current.mtd.net);spys.push(current.mtd.spy??0);}
 const compound=(xs:readonly number[])=>xs.reduce((v,r)=>v*(1+r),1)-1;
 const reported=incomplete||(strict&&nets.length===0);
 return {portfolio:reported?null:compound(nets),spy:reported?null:compound(spys),periods:periods.length,matchedPeriods:matched.length,
  beatSpy:matched.filter(p=>p.net!>p.spy!).length};
}
