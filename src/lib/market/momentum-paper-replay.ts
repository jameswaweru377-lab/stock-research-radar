/** Offline, research-only replay of one preselected symbol. No live requests or orders. */
import {analyzeClosedBars, evaluatePaperSignal, PAPER_MAX_TRADE_AGE_MS, PAPER_POLL_SECONDS, PAPER_RULE_VERSION,
  type PaperAction, type PaperObservation, type PaperReading, type PaperFeatures} from "./momentum-paper-engine";
import {validateReversals, type ReversalValidation} from "./reversal-validation";
import type {MomentumBar} from "./momentum-engine";

type Trade=NonNullable<PaperObservation["trade"]>;
type Quote=NonNullable<PaperObservation["quote"]>;
export type ReplayInput={
  symbol:string; sessionDate:string; sessionStart:string; sessionEnd:string; from:string; to:string;
  bars:MomentumBar[]; warmup:MomentumBar[]; trades:Trade[]; quotes:Quote[];
  /** Adverse slippage/fee allowance in basis points on each side, in addition to quoted spread. */
  slippageBps:number;
  /** Assumed availability delay after a historical candle's minute ends. Not measured publication latency. */
  barDelaySeconds:number;
  /** Optional delayed consolidated SIP reference, never passed to the live evaluator. */
  referenceBars?:{timestamp:string;close:number}[];
};
type Pending={signalAt:number};
type Position={entrySignalAt:number;entryAt:number;entryPrice:number;worstBid:number;exit:Pending|null;exitExpired:boolean};
export type ReplayRoundTrip={
  entrySignalAt:string;entryAt:string;entryPrice:number;exitSignalAt:string;exitAt:string;exitPrice:number;
  netReturnPct:number;maxAdverseExcursionPct:number;
};
export type ReplaySignal={at:string;action:PaperAction|"CAUTION"|"RECOVERY WATCH";reason:string;price:number;signalSpreadBps:number|null;followThrough60sPct:number|null;followThrough300sPct:number|null};
export type DirectionalOutcome={observed:number;measured:number;missing:number;matched:number;flat:number;opposite:number;accuracyPct:number|null;meanDirectionalPct:number|null;afterAllowanceMatched:number;meanAfterAllowancePct:number|null};
export type ReplayResult={
  ruleVersion:string; symbol:string;from:string;to:string;slippageBps:number;barDelaySeconds:number;
  evaluations:number;blockedEvaluations:number;eligibleWaitEvaluations:number;blockedReasons:Record<string,number>;polls:number;freshTradePolls:number;freshQuotePolls:number;usableQuotePolls:number;
  actionSeconds:Record<PaperAction,number>;referenceEntries:number;referenceExits:number;
  signals:ReplaySignal[];warnings:ReplaySignal[];recoveryWatches:ReplaySignal[];directionalOutcomes:Record<string,Record<"60s"|"300s",DirectionalOutcome>>;waitReasons:Record<string,number>;
  completed:ReplayRoundTrip[];unfilledEntries:number;pendingEntries:number;unfilledExits:number;
  pendingExits:number;openPositions:number;meanNetReturnPct:number|null;winRatePct:number|null;
  reversalValidation:Record<"combined"|"confirmed"|"caution"|"recovery"|"strong",ReversalValidation>|null;
};
const iso=(n:number)=>new Date(n).toISOString();
const positive=(n:number)=>Number.isFinite(n)&&n>0;
/** RFC3339 feeds can carry nanoseconds. Round UP to the first observable millisecond to avoid look-ahead. */
function eventTime(stamp:string):number{
  const time=Date.parse(stamp);
  const fraction=/\.(\d+)Z$/.exec(stamp)?.[1];
  return time+(fraction&&/[1-9]/.test(fraction.slice(3))?1:0);
}
function sorted<T extends {at:string}>(events:T[]):T[]{
  if(events.length>500_000||events.some(e=>!Number.isFinite(eventTime(e.at))))throw new Error("Invalid or oversized replay event stream");
  return [...events].sort((a,b)=>eventTime(a.at)-eventTime(b.at));
}
function fresh(at:string,now:number){const age=now-eventTime(at);return Number.isFinite(age)&&age>=0&&age<=PAPER_MAX_TRADE_AGE_MS;}
function usableQuote(q:Quote|null,now:number):q is Quote{
  return q!==null&&fresh(q.at,now)&&positive(q.bid)&&positive(q.ask)&&q.ask>=q.bid&&
    (q.ask-q.bid)/((q.ask+q.bid)/2)*10_000<=100;
}
const isDirectional=(a:PaperAction)=>a==="BUY"||a==="STRONG BUY"||a==="SELL"||a==="STRONG SELL";

/**
 * Fixed-cohort replay, NOT reconstructed market ranks. Historical bars are assumed available after
 * their close + configured delay. Polls are 2s apart, evaluation 1s; no network latency is invented.
 * Paper positions use only later, valid sampled quotes and never assume fills at the signal price.
 * A missed exit blocks further modeled entries for this symbol; open/missed fills never count as wins.
 */
export function replayPaperMomentum(input:ReplayInput):ReplayResult{
  const start=Date.parse(input.sessionStart),end=Date.parse(input.sessionEnd),from=Date.parse(input.from),to=Date.parse(input.to);
  if(![start,end,from,to].every(Number.isFinite)||start>from||from>=to||to>end||end-start>7*3600_000||end<=start||
      from%1000!==0||to%1000!==0||!Number.isFinite(input.slippageBps)||input.slippageBps<0||input.slippageBps>100||
      !Number.isInteger(input.barDelaySeconds)||input.barDelaySeconds<0||input.barDelaySeconds>60||
      input.bars.length>1000||input.warmup.length>1000)throw new Error("Invalid bounded replay configuration");

  const trades=sorted(input.trades),quotes=sorted(input.quotes),cost=input.slippageBps/10_000;
  const r:ReplayResult={ruleVersion:PAPER_RULE_VERSION,symbol:input.symbol,from:input.from,to:input.to,
    slippageBps:input.slippageBps,barDelaySeconds:input.barDelaySeconds,evaluations:0,blockedEvaluations:0,eligibleWaitEvaluations:0,blockedReasons:{},polls:0,freshTradePolls:0,freshQuotePolls:0,usableQuotePolls:0,
    actionSeconds:{"WAIT":0,"BUY":0,"STRONG BUY":0,"HOLD":0,"SELL":0,"STRONG SELL":0},referenceEntries:0,referenceExits:0,
    signals:[],warnings:[],recoveryWatches:[],directionalOutcomes:{},waitReasons:{},completed:[],unfilledEntries:0,pendingEntries:0,unfilledExits:0,pendingExits:0,openPositions:0,
    meanNetReturnPct:null,winRatePct:null,reversalValidation:null};
  const followThrough=new Map<number,{signal:ReplaySignal;field:"followThrough60sPct"|"followThrough300sPct"}[]>();
  let ti=0,qi=0,trade:Trade|null=null,quote:Quote|null=null,features:PaperFeatures|null=null;
  let previous:PaperReading|undefined,featureMinute=-Infinity,entry:Pending|null=null,position:Position|null=null;
  for(let now=from;now<=to;now+=1000){
    const poll=(now-from)%(PAPER_POLL_SECONDS*1000)===0;
    if(poll){
      r.polls++;
      while(ti<trades.length&&eventTime(trades[ti].at)<=now){
        if(eventTime(trades[ti].at)>=start)trade=trades[ti];
        ti++;
      }
      while(qi<quotes.length&&eventTime(quotes[qi].at)<=now){
        if(eventTime(quotes[qi].at)>=start)quote=quotes[qi];
        qi++;
      }
      if(trade&&positive(trade.price)&&fresh(trade.at,now))r.freshTradePolls++;
      if(quote&&fresh(quote.at,now))r.freshQuotePolls++;
      if(usableQuote(quote,now))r.usableQuotePolls++;
      const cutoff=now-input.barDelaySeconds*1000,minute=Math.floor((cutoff-start)/60_000);
      if(minute!==featureMinute){features=analyzeClosedBars(input.bars,input.warmup,input.sessionStart,cutoff);featureMinute=minute;}
    }
    const observation:PaperObservation={symbol:input.symbol,name:input.symbol,rank:0,dailyChangePct:0,sessionDate:input.sessionDate,
      trade,quote,features,reason:null};
    const reading=evaluatePaperSignal(observation,previous,now);
    r.evaluations++;r.actionSeconds[reading.action]++;
    if(reading.action==="WAIT"){
      r.waitReasons[reading.reason]=(r.waitReasons[reading.reason]??0)+1;
      if(reading.dataUnavailable){r.blockedEvaluations++;r.blockedReasons[reading.reason]=(r.blockedReasons[reading.reason]??0)+1;}
      else r.eligibleWaitEvaluations++;
    }
    // Outcome measurements are read only at their fixed future horizon. They never enter evaluatePaperSignal.
    const due=followThrough.get(now);
    if(due){
      if(trade&&positive(trade.price)&&fresh(trade.at,now)){
        for(const {signal,field} of due){
          const sign=signal.action==="BUY"||signal.action==="STRONG BUY"||signal.action==="RECOVERY WATCH"?1:-1;
          signal[field]=sign*(trade.price/signal.price-1)*100;
        }
      }
      followThrough.delete(now);
    }
    const directional=isDirectional(reading.action)&&reading.action!==previous?.action;
    const caution=Boolean(reading.warning&&reading.warningAt!==previous?.warningAt);
    const recoveryWatch=Boolean(reading.recoveryWatch&&reading.recoveryWatchAt!==previous?.recoveryWatchAt);
    if((directional||caution||recoveryWatch)&&trade&&positive(trade.price)){
      const signal:ReplaySignal={at:iso(now),action:caution?"CAUTION":recoveryWatch?"RECOVERY WATCH":reading.action,reason:caution?reading.warning!:recoveryWatch?reading.recoveryWatch!:reading.reason,price:trade.price,
        signalSpreadBps:reading.spreadBps,followThrough60sPct:null,followThrough300sPct:null};
      if(caution)r.warnings.push(signal);else if(recoveryWatch)r.recoveryWatches.push(signal);else r.signals.push(signal);
      for(const [delay,field] of [[60_000,"followThrough60sPct"],[300_000,"followThrough300sPct"]] as const){
        const dueAt=now+delay;
        followThrough.set(dueAt,[...(followThrough.get(dueAt)??[]),{signal,field}]);
      }
    }
    if(reading.paperEntry&&!previous?.paperEntry){
      r.referenceEntries++;
      if(!position&&!entry)entry={signalAt:now};
    }
    if(!reading.paperEntry&&previous?.paperEntry){
      r.referenceExits++;
      if(entry){r.unfilledEntries++;entry=null;}
      if(position&&!position.exit&&!position.exitExpired)position.exit={signalAt:now};
    }
    if(entry&&now-entry.signalAt>PAPER_MAX_TRADE_AGE_MS){r.unfilledEntries++;entry=null;}
    if(position?.exit&&now-position.exit.signalAt>PAPER_MAX_TRADE_AGE_MS){
      r.unfilledExits++;position.exit=null;position.exitExpired=true;
    }
    if(poll&&usableQuote(quote,now)){
      const quoteAt=eventTime(quote.at);
      if(position)position.worstBid=Math.min(position.worstBid,quote.bid*(1-cost));
      if(position?.exit&&quoteAt>position.exit.signalAt){
        const exitPrice=quote.bid*(1-cost);
        r.completed.push({entrySignalAt:iso(position.entrySignalAt),entryAt:iso(position.entryAt),entryPrice:position.entryPrice,
          exitSignalAt:iso(position.exit.signalAt),exitAt:iso(now),exitPrice,
          netReturnPct:(exitPrice/position.entryPrice-1)*100,maxAdverseExcursionPct:Math.min(0,(position.worstBid/position.entryPrice-1)*100)});
        position=null;
      }
      if(entry&&!position&&reading.paperEntry&&quoteAt>entry.signalAt){
        position={entrySignalAt:entry.signalAt,entryAt:now,entryPrice:quote.ask*(1+cost),worstBid:quote.bid*(1-cost),exit:null,exitExpired:false};
        entry=null;
      }
    }
    previous=reading;
  }
  r.pendingEntries=entry?1:0;r.pendingExits=position?.exit?1:0;r.openPositions=position?1:0;
  if(r.completed.length){
    r.meanNetReturnPct=r.completed.reduce((s,t)=>s+t.netReturnPct,0)/r.completed.length;
    r.winRatePct=100*r.completed.filter(t=>t.netReturnPct>0).length/r.completed.length;
  }
  const groups:Record<string,ReplaySignal[]>={BUY:[],SELL:[], "STRONG BUY":[], "STRONG SELL":[], "experimental-reversal":[], "experimental-bullish-recovery":r.recoveryWatches, "early-caution":r.warnings};
  for(const signal of r.signals){
    groups[signal.action]?.push(signal);
    if(signal.reason.startsWith("Experimental reversal:"))groups["experimental-reversal"].push(signal);
  }
  for(const [group,signals] of Object.entries(groups)){
    const summarize=(field:"followThrough60sPct"|"followThrough300sPct"):DirectionalOutcome=>{
      const values=signals.map(s=>s[field]).filter((v):v is number=>v!==null);
      const matched=values.filter(v=>v>0).length,flat=values.filter(v=>v===0).length;
      // Sensitivity allowance only: observed signal spread plus adverse per-side cost. Not an executable return.
      const afterAllowance=signals.flatMap(s=>s[field]!==null&&s.signalSpreadBps!==null?[s[field]!-(s.signalSpreadBps+2*input.slippageBps)/100]:[]);
      return {observed:signals.length,measured:values.length,missing:signals.length-values.length,matched,flat,opposite:values.length-matched-flat,
        accuracyPct:values.length?100*matched/values.length:null,meanDirectionalPct:values.length?values.reduce((a,b)=>a+b,0)/values.length:null,
        afterAllowanceMatched:afterAllowance.filter(v=>v>0).length,meanAfterAllowancePct:afterAllowance.length?afterAllowance.reduce((a,b)=>a+b,0)/afterAllowance.length:null};
    };
    r.directionalOutcomes[group]={"60s":summarize("followThrough60sPct"),"300s":summarize("followThrough300sPct")};
  }
  if(input.referenceBars!==undefined){
    const score=(alerts:ReplaySignal[])=>validateReversals({from:input.from,to:input.to,referenceBars:input.referenceBars!,alerts:alerts.flatMap(a=>a.action==="HOLD"||a.action==="WAIT"?[]:[{at:a.at,action:a.action}])});
    r.reversalValidation={
      combined:score([...r.signals,...r.warnings,...r.recoveryWatches]),confirmed:score(r.signals),
      caution:score(r.warnings),recovery:score(r.recoveryWatches),strong:score(r.signals.filter(s=>s.action==="STRONG BUY"||s.action==="STRONG SELL")),
    };
  }
  return r;
}

