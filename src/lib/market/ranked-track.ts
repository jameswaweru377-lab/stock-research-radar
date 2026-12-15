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

export type Holding={symbol:string;base:number|null};
export type TrackPeriod={from:string;to:string;holdings:string[];bought:string[];sold:string[];cost:number;gross:number;net:number;spy:number|null;
 /** Per holding: return over the period (null = no price; counted as 0). */ returns:Record<string,number|null>};
export type TrackFile={version:1;startedAt:string;method:string;
 current:{asof:string;holdings:Holding[];bought:string[];sold:string[];cost:number;spyBase:number|null;
  mtd:{asOf:string|null;gross:number|null;net:number|null;spy:number|null;priced:number}};
 periods:TrackPeriod[];updatedAt:string};

export const TRACK_METHOD="Paper portfolio: Ranked top 20, equal weight, keep while in the top 40, refilled at each monthly ranking; trading costs 0.15–0.70% per trade by liquidity; closing prices adjusted for splits; dividends not included.";

const mean=(xs:readonly number[])=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:0;

/** Turnover cost at a rebalance: sells of dropped holdings and buys of new ones, each 1/20 of the portfolio. */
export function rebalanceCost(previous:readonly string[],next:readonly string[],dollars:Record<string,number|null|undefined>){
 const sold=previous.filter(s=>!next.includes(s)),bought=next.filter(s=>!previous.includes(s));
 const cost=[...sold,...bought].reduce((sum,s)=>sum+trackCost(dollars[s])/TRACK_TOP,0);
 return {sold,bought,cost};
}

/** Start the record at a ranking: buy the top 20. */
export function startTrack(asof:string,order:readonly string[],bases:Record<string,number|null>,spyBase:number|null,dollars:Record<string,number|null|undefined>,now:string):TrackFile{
 const holdings=chooseHoldings(order,[]);
 const {sold,bought,cost}=rebalanceCost([],holdings,dollars);
 return {version:1,startedAt:asof,method:TRACK_METHOD,periods:[],updatedAt:now,
  current:{asof,holdings:holdings.map(symbol=>({symbol,base:bases[symbol]??null})),bought,sold,cost,spyBase,mtd:{asOf:null,gross:null,net:null,spy:null,priced:0}}};
}

/** Period return from the holdings' base closes to closes at the period end. A holding without an end price
 * (stopped trading) counts its last known close if given, else 0. */
export function periodReturns(holdings:readonly Holding[],closes:Record<string,number|null|undefined>){
 const returns:Record<string,number|null>={};
 for(const h of holdings){const c=closes[h.symbol];returns[h.symbol]=h.base&&c?c/h.base-1:null;}
 return {returns,gross:mean(holdings.map(h=>returns[h.symbol]??0))};
}

/** A new ranking arrived: close the current period at its date and open the next one with the buffer rule. */
export function rollTrack(track:TrackFile,asof:string,order:readonly string[],closesAtAsof:Record<string,number|null|undefined>,spyAtAsof:number|null,
 dollars:Record<string,number|null|undefined>,now:string):TrackFile{
 if(asof<=track.current.asof)return track;
 const cur=track.current,{returns,gross}=periodReturns(cur.holdings,closesAtAsof);
 const net=(1+gross)*(1-cur.cost)-1;
 const spy=cur.spyBase&&spyAtAsof?spyAtAsof/cur.spyBase-1:null;
 const period:TrackPeriod={from:cur.asof,to:asof,holdings:cur.holdings.map(h=>h.symbol),bought:cur.bought,sold:cur.sold,cost:cur.cost,gross,net,spy,returns};
 const prev=cur.holdings.map(h=>h.symbol),next=chooseHoldings(order,prev);
 const {sold,bought,cost}=rebalanceCost(prev,next,dollars);
 return {...track,periods:[...track.periods,period],updatedAt:now,
  current:{asof,holdings:next.map(symbol=>({symbol,base:closesAtAsof[symbol]??null})),bought,sold,cost,spyBase:spyAtAsof,mtd:{asOf:null,gross:null,net:null,spy:null,priced:0}}};
}

/** Month to date from the latest closes. */
export function withMonthToDate(track:TrackFile,latest:Record<string,number|null|undefined>,spyLatest:number|null,asOf:string):TrackFile{
 const cur=track.current,{returns,gross}=periodReturns(cur.holdings,latest);
 const priced=Object.values(returns).filter(v=>v!==null).length;
 return {...track,current:{...cur,mtd:{asOf,gross,net:(1+gross)*(1-cur.cost)-1,spy:cur.spyBase&&spyLatest?spyLatest/cur.spyBase-1:null,priced}}};
}

/** Totals across closed periods plus the month to date: compounded portfolio and SPY. */
export function trackTotals(track:TrackFile){
 const nets=track.periods.map(p=>p.net),spys=track.periods.map(p=>p.spy??0);
 if(track.current.mtd.net!==null){nets.push(track.current.mtd.net);spys.push(track.current.mtd.spy??0);}
 const compound=(xs:readonly number[])=>xs.reduce((v,r)=>v*(1+r),1)-1;
 return {portfolio:compound(nets),spy:compound(spys),periods:track.periods.length,beatSpy:track.periods.filter(p=>p.spy!==null&&p.net>p.spy).length};
}
