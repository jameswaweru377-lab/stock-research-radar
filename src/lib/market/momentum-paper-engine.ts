/** Experimental research-only signal rules. No network, portfolio orders, or calibrated probabilities. */
import type { PatternContext } from "./classical-patterns";
import type { MomentumBar } from "./momentum-engine";

export const PAPER_RULE_VERSION = "top-mover-paper-v3-caution-recovery";
export const PAPER_POLL_SECONDS = 2;
export const PAPER_MAX_TRADE_AGE_MS = 15_000;
const MINUTE = 60_000;
const EPISODE_COOLDOWN_MS = 120_000;
export type PaperStrategy = "volume-breakout" | "ema-pullback" | "fair-value-gap" | "liquidity-sweep" | "macd-cross";
export type PaperAction = "WAIT" | "BUY" | "STRONG BUY" | "HOLD" | "SELL" | "STRONG SELL";
export type PaperFeatures = {
  closedAt: string; lastClose: number; atr: number; ema9: number; ema20: number; rsi: number;
  vwap: number; volumeRatio: number; support: number; resistance: number;
  bullish: PaperStrategy[]; bearish: PaperStrategy[]; warmupBars: number;
};
export type PaperObservation = {
  symbol: string; name: string; rank: number; dailyChangePct: number; rankPrice?: number; sessionDate: string;
  trade: { price: number; at: string } | null;
  quote: { bid: number; ask: number; at: string } | null;
  features: PaperFeatures | null; chartBars?: MomentumBar[]; patternContext?: PatternContext | null; reason: string | null;
};
type Tick = { at: number; price: number };
type PaperEntry = { price: number; invalidation: number; at: string };
export type PaperReading = {
  symbol: string; sessionDate: string; action: PaperAction; reason: string;
  changedAt: number; asOf: string | null; ticks: Tick[];
  candidate: PaperAction | null; candidateCount: number; candidateAt: number | null;
  paperEntry: PaperEntry | null; return10s: number | null; spreadBps: number | null;
  /** Separate research warning; never creates or closes a paper reference. */
  warning?: string | null; warningAt?: number | null;
  lastExperimentalSellAt?: number | null;
  recoveryWatch?: string | null; recoveryWatchAt?: number | null; recoveryCandidateAt?: number | null;
  dataUnavailable?: boolean;
};
const finitePositive = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n > 0;
const validBar = (b: MomentumBar) => Number.isFinite(Date.parse(b.timestamp)) &&
  [b.open, b.high, b.low, b.close].every(finitePositive) &&
  Number.isSafeInteger(b.volume) && b.volume > 0 &&
  b.low <= Math.min(b.open, b.close) && b.high >= Math.max(b.open, b.close);
const average = (a: number[]) => a.reduce((sum,n) => sum+n, 0) / a.length;
function ema(values: number[], n: number): number[] {
  const alpha = 2 / (n+1);
  const out = [values[0]];
  for (let i=1;i<values.length;i++) out.push(alpha*values[i]+(1-alpha)*out[i-1]);
  return out;
}
function wilder(values: number[], n: number): number {
  let value = average(values.slice(0,n));
  for (let i=n;i<values.length;i++) value = (value*(n-1)+values[i])/n;
  return value;
}
function atrAndRsi(bars: MomentumBar[]) {
  const tr: number[] = [], gains: number[] = [], losses: number[] = [];
  for (let i=1;i<bars.length;i++) {
    const b=bars[i], prev=bars[i-1].close, d=b.close-prev;
    tr.push(Math.max(b.high-b.low, Math.abs(b.high-prev), Math.abs(b.low-prev)));
    gains.push(Math.max(d,0)); losses.push(Math.max(-d,0));
  }
  const gain=wilder(gains,14), loss=wilder(losses,14);
  return { atr:wilder(tr,14), rsi:loss===0 ? gain===0 ? 50 : 100 : 100-100/(1+gain/loss) };
}
function contiguousTail(bars: MomentumBar[]): MomentumBar[] {
  const tail=bars.slice(-1);
  for (let i=bars.length-2;i>=0;i--) {
    if (Date.parse(tail[0].timestamp)-Date.parse(bars[i].timestamp)!==MINUTE) break;
    tail.unshift(bars[i]);
  }
  return tail;
}

/** All strategy patterns use current-session CLOSED bars only. Previous-session bars seed indicators, never VWAP or price patterns. */
export function analyzeClosedBars(current: MomentumBar[], warmup: MomentumBar[], sessionStart: string, now: number): PaperFeatures | null {
  const start=Date.parse(sessionStart);
  if (!Number.isFinite(start) || !Number.isFinite(now) || !Array.isArray(current) || !Array.isArray(warmup)) return null;
  const closed=current.filter(b=>Date.parse(b.timestamp)>=start && Date.parse(b.timestamp)+MINUTE<=now);
  if (!closed.length || closed.some((b,i)=>!validBar(b) || (Date.parse(b.timestamp)-start)%MINUTE!==0 ||
      (i>0 && Date.parse(b.timestamp)<=Date.parse(closed[i-1].timestamp)))) return null;
  const tail=contiguousTail(closed);
  if (tail.length<6) return null;
  const latest=tail.at(-1)!;
  // A minute timestamp is the bar OPEN; its right boundary is the actual close.
  const closedAt=Date.parse(latest.timestamp)+MINUTE;
  if (now-closedAt>120_000) return null;
  const prior=warmup.filter(b=>validBar(b) && Date.parse(b.timestamp)+MINUTE<=start)
    .sort((a,b)=>Date.parse(a.timestamp)-Date.parse(b.timestamp));
  const usableWarmup=contiguousTail(prior).slice(-80);
  const indicators=[...usableWarmup,...tail].slice(-120);
  if (indicators.length<20) return null;
  const closes=indicators.map(b=>b.close);
  const fast=ema(closes,9), slow=ema(closes,20);
  const ema9=fast.at(-1)!, ema20=slow.at(-1)!;
  const {atr,rsi}=atrAndRsi(indicators);
  if (!finitePositive(atr)) return null;
  const totalVolume=closed.reduce((s,b)=>s+b.volume,0);
  const vwap=closed.reduce((s,b)=>s+b.volume*(b.high+b.low+b.close)/3,0)/totalVolume;
  const volumeBaseline=indicators.slice(-21,-1).map(b=>b.volume);
  const volumeRatio=latest.volume/average(volumeBaseline);
  const preceding=tail.slice(-16,-1);
  const support=Math.min(...preceding.map(b=>b.low));
  const resistance=Math.max(...preceding.map(b=>b.high));
  const bullish:PaperStrategy[]=[], bearish:PaperStrategy[]=[];
  if (latest.close>resistance && volumeRatio>=1.5) bullish.push("volume-breakout");
  if (latest.close<support && volumeRatio>=1.5) bearish.push("volume-breakout");
  if (ema9>ema20 && latest.low<=ema9 && latest.close>ema9 && latest.close>latest.open && rsi>50 && volumeRatio>=1.2) bullish.push("ema-pullback");
  if (ema9<ema20 && latest.high>=ema9 && latest.close<ema9 && latest.close<latest.open && rsi<50 && volumeRatio>=1.2) bearish.push("ema-pullback");
  // A gap cannot confirm on its forming bar. A later closed retest must reclaim the zone, with no intermediate invalidation.
  for (let i=Math.max(2,tail.length-12);i<tail.length-1;i++) {
    const a=tail[i-2], displacement=tail[i-1], c=tail[i];
    const intervening=tail.slice(i+1,-1);
    if (c.low-a.high>=.1*atr && displacement.close-displacement.open>=.8*atr &&
        intervening.every(b=>b.low>c.low) && latest.low<=c.low && latest.low>=a.high && latest.close>c.low) {
      if (!bullish.includes("fair-value-gap")) bullish.push("fair-value-gap");
    }
    if (a.low-c.high>=.1*atr && displacement.open-displacement.close>=.8*atr &&
        intervening.every(b=>b.high<c.high) && latest.high>=c.high && latest.high<=a.low && latest.close<c.high) {
      if (!bearish.includes("fair-value-gap")) bearish.push("fair-value-gap");
    }
  }
  // Sweep a pre-existing level on the penultimate closed bar, then close through the opposite short-range structure.
  const sweep=tail.at(-2)!;
  const before=tail.slice(-7,-2);
  if (before.length===5) {
    const lo=Math.min(...before.map(b=>b.low)), hi=Math.max(...before.map(b=>b.high));
    if (sweep.low<lo && sweep.close>lo && latest.close>Math.max(...before.slice(-3).map(b=>b.high),sweep.high)) bullish.push("liquidity-sweep");
    if (sweep.high>hi && sweep.close<hi && latest.close<Math.min(...before.slice(-3).map(b=>b.low),sweep.low)) bearish.push("liquidity-sweep");
  }
  if (indicators.length>=35) {
    const e12=ema(closes,12),e26=ema(closes,26);
    const macd=e12.map((v,i)=>v-e26[i]), sig=ema(macd,9);
    const previous=macd.at(-2)!-sig.at(-2)!, histogram=macd.at(-1)!-sig.at(-1)!;
    if (previous<=0 && histogram>0 && latest.close>ema20 && volumeRatio>=1.2) bullish.push("macd-cross");
    if (previous>=0 && histogram<0 && latest.close<ema20 && volumeRatio>=1.2) bearish.push("macd-cross");
  }
  return {closedAt:new Date(closedAt).toISOString(),lastClose:latest.close,atr,ema9,ema20,rsi,vwap,volumeRatio,support,resistance,bullish,bearish,warmupBars:usableWarmup.length};
}

const strategyNames:Record<PaperStrategy,string>={
  "volume-breakout":"volume breakout","ema-pullback":"EMA/RSI pullback", "fair-value-gap":"fair value gap retest",
  "liquidity-sweep":"liquidity sweep and structure break","macd-cross":"MACD cross",
};
const explain=(s:PaperStrategy[])=>s.map(x=>strategyNames[x]).join(" + ");
const families=(s:PaperStrategy[])=>new Set(s.map(x=>x==="ema-pullback"||x==="macd-cross"?"trend":"price-structure")).size;
const entryAction=(a:PaperAction)=>a==="BUY"||a==="STRONG BUY";
const exitAction=(a:PaperAction)=>a==="SELL"||a==="STRONG SELL";
const fresh=(at:string,now:number)=>{const age=now-Date.parse(at);return Number.isFinite(age)&&age>=-2000&&age<=PAPER_MAX_TRADE_AGE_MS;};

/** Re-evaluate each second; count distinct observed trade timestamps, never repeated polling responses. */
export function evaluatePaperSignal(o: PaperObservation, previous: PaperReading | undefined, now: number): PaperReading {
  const same=previous?.symbol===o.symbol && previous.sessionDate===o.sessionDate;
  const p=same?previous:undefined;
  const ticks=(p?.ticks??[]).filter(t=>t.at>=now-90_000 && t.at<=now+2000);
  const price=o.trade?.price, tradeAt=Date.parse(o.trade?.at??"");
  const latest=ticks.at(-1);
  const newTrade=finitePositive(price)&&Number.isFinite(tradeAt)&&fresh(o.trade!.at,now)&&(!latest||tradeAt>latest.at);
  const tickQuote=o.quote;
  const tickSpread=tickQuote&&finitePositive(tickQuote.bid)&&finitePositive(tickQuote.ask)&&tickQuote.ask>=tickQuote.bid
    ?(tickQuote.ask-tickQuote.bid)/((tickQuote.ask+tickQuote.bid)/2)*10_000:null;
  // Never let a rejected observation seed later reversal or momentum confirmation.
  if(newTrade&&!o.reason&&tickQuote&&fresh(tickQuote.at,now)&&tickSpread!==null&&tickSpread<=100&&
      price>=1&&price>=tickQuote.bid*.99&&price<=tickQuote.ask*1.01) ticks.push({at:tradeAt,price});
  while(ticks.length>45)ticks.shift();
  const anchor=ticks.filter(t=>tradeAt-t.at>=5000&&tradeAt-t.at<=20_000)
    .sort((a,b)=>Math.abs(tradeAt-a.at-10_000)-Math.abs(tradeAt-b.at-10_000))[0];
  const return10s=anchor&&finitePositive(price)?price/anchor.price-1:null;
  const quote=o.quote;
  const spreadBps=quote&&finitePositive(quote.bid)&&finitePositive(quote.ask)&&quote.ask>=quote.bid
    ?(quote.ask-quote.bid)/((quote.ask+quote.bid)/2)*10_000:null;
  let paperEntry=p?.paperEntry??null;
  let warning:string|null=null,warningAt=p?.warningAt??null;
  let lastExperimentalSellAt=p?.lastExperimentalSellAt??null;
  let recoveryWatch:string|null=null,recoveryWatchAt=p?.recoveryWatchAt??null,recoveryCandidateAt:number|null=null;
  let dataUnavailable=false;
  const make=(action:PaperAction,reason:string,candidate:PaperAction|null=null,candidateCount=0,candidateAt:number|null=null):PaperReading=>({
    symbol:o.symbol, sessionDate:o.sessionDate, action, reason, changedAt:p?.action===action?p.changedAt:now,
    asOf:o.trade?.at??null,ticks,candidate,candidateCount,candidateAt,paperEntry,return10s,spreadBps,
    warning:action==="WAIT"||action==="HOLD"?warning:null,warningAt,lastExperimentalSellAt,dataUnavailable,
    recoveryWatch:action==="WAIT"||action==="HOLD"?recoveryWatch:null,recoveryWatchAt,recoveryCandidateAt,
  });
  const wait=(reason:string)=>make("WAIT",reason);
  const unavailable=(reason:string)=>{dataUnavailable=true;return wait(reason);};
  if(o.reason)return unavailable(o.reason);
  if(!o.trade||!finitePositive(price)||!fresh(o.trade.at,now))return unavailable("Trade data is missing or stale.");
  if(latest&&tradeAt<latest.at)return unavailable("Out-of-order trade observation; waiting for fresh data.");
  if(!quote||spreadBps===null||!fresh(quote.at,now))return unavailable("Bid/ask quote is missing or stale.");
  if(price<1||spreadBps>100)return unavailable("Low price or wide spread; entry risk is too high.");
  if(price<quote.bid*.99||price>quote.ask*1.01)return unavailable("Trade and current quote disagree; waiting for a consistent price.");
  const f=o.features;
  const barAge=now-Date.parse(f?.closedAt??"");
  if(!f||!Number.isFinite(barAge)||barAge<0||barAge>120_000||!finitePositive(f.atr)||!finitePositive(f.vwap))return unavailable("Waiting for sufficient fresh, completed minute candles.");
  if(paperEntry&&price<=paperEntry.invalidation){
    paperEntry=null;
    return make("STRONG SELL","Paper position invalidated at its protective price. No order was placed.");
  }
  // Keep a valid immediate risk exit visible for five seconds rather than erasing it on the next render.
  if(p?.action==="STRONG SELL"&&p.reason.startsWith("Paper position invalidated")&&now-p.changedAt<5000)return make(p.action,p.reason);
  const overextended=price-f.vwap>=Math.max(.03*f.vwap,2.5*f.atr);
  const bullish=f.bullish.length>0&&price>=f.lastClose&&price>f.ema9&&return10s!==null&&return10s>=.001;
  const bearish=f.bearish.length>0&&price<=f.lastClose&&price<f.ema9&&return10s!==null&&return10s<=-.001;
  // Independent experimental reversal candidate: a previously observed high above EMA9,
  // a material ATR-adjusted drawdown, loss of EMA9 and the closed price, and fresh downward movement.
  // This is not a sixth calibrated candle strategy and cannot by itself produce STRONG SELL.
  const recent=ticks.filter(t=>t.at<tradeAt&&tradeAt-t.at<=60_000);
  const recentPeak=Math.max(0,...recent.map(t=>t.price));
  const recentTrough=Math.min(Infinity,...recent.map(t=>t.price));
  const reversal=recentPeak>Math.max(f.ema9,f.lastClose)&&price<f.ema9&&price<f.lastClose&&
    recentPeak-price>=Math.max(f.atr,.005*recentPeak)&&return10s!==null&&return10s<=-.001;
  const recovery=recentTrough<Math.min(f.ema9,f.lastClose)&&price>f.ema9&&price>f.lastClose&&
    price-recentTrough>=Math.max(f.atr,.005*recentTrough)&&return10s!==null&&return10s>=.001;
  // Early warning is deliberately weaker than a directional reversal. Require two descending
  // validated samples after the peak and half-ATR / 0.25% drawdown before support is fully lost.
  const priorSample=recent.at(-1);
  if(!bearish&&!reversal&&recentPeak>Math.max(f.ema9,f.lastClose)&&priorSample&&priorSample.price<recentPeak&&price<=priorSample.price&&
      recentPeak-price>=Math.max(.5*f.atr,.0025*recentPeak)&&return10s!==null&&return10s<=-.001){
    warning="Weakening momentum: price is retreating from a recent high. No confirmed sell yet.";
    if(newTrade&&(warningAt===null||now-warningAt>=EPISODE_COOLDOWN_MS))warningAt=now;
  }
  // Research only: a bounce can be a trap. Do not turn a recovery watch into a BUY
  // or create a paper reference without independently validated evidence.
  if(recovery&&!bullish&&!bearish&&!reversal&&!overextended){
    recoveryCandidateAt=newTrade?tradeAt:p?.recoveryCandidateAt??null;
    const priorAt=p?.recoveryCandidateAt;
    if(p?.recoveryWatch||(newTrade&&priorAt!=null&&tradeAt>priorAt&&tradeAt-priorAt<=20_000)){
      recoveryWatch="Bullish recovery watch: price regained EMA9 and the closed price after a bounce. No confirmed buy.";
      if(newTrade&&(recoveryWatchAt===null||now-recoveryWatchAt>=EPISODE_COOLDOWN_MS))recoveryWatchAt=now;
    }
  }
  let raw:PaperAction,reason:string,experimental=false;
  if(bearish){
    raw=families(f.bearish)>=2&&price<f.ema20?"STRONG SELL":"SELL";reason="Closed bearish setup: "+explain(f.bearish)+". Sampled price weakening.";
  }else if(reversal){
    experimental=true;raw="SELL";reason="Experimental reversal: price lost EMA9 and the closed price after a material drop from a recent high. Sampled price weakening.";
  }else if(overextended){
    return paperEntry&&price>f.ema20?make("HOLD","Overextended; no new paper entry. Existing paper reference remains above its invalidation."):
      wait("Overextended above observed session VWAP; wait for another setup.");
  }else if(bullish){
    raw=families(f.bullish)>=2&&price>f.ema20?"STRONG BUY":"BUY";reason="Closed bullish setup: "+explain(f.bullish)+". Sampled price strengthening.";
  }else if(paperEntry&&price>=f.ema20){
    return make("HOLD","Existing paper reference remains above invalidation and EMA20.");
  }else{
    return wait(return10s===null?"Gathering distinct recent trade observations.":"No confirmed entry or exit setup.");
  }
  // Risk invalidation above is immediate; positive or directional transitions need two distinct trades.
  if(p?.action===raw){
    return make(raw,reason);
  }
  if(experimental&&lastExperimentalSellAt!==null&&now-lastExperimentalSellAt<EPISODE_COOLDOWN_MS&&!paperEntry)
    return wait("Experimental reversal already recorded in this two-minute episode.");
  const candidateCount=p?.candidate===raw?(p.candidateCount+(newTrade&&tradeAt!==p.candidateAt?1:0)):(newTrade?1:0);
  if(candidateCount<2)return make(paperEntry&&!exitAction(raw)?"HOLD":"WAIT","Checking "+raw.toLowerCase()+" setup on a second distinct trade.",raw,candidateCount,newTrade?tradeAt:p?.candidateAt??null);
  if(entryAction(raw)&&!paperEntry){
    const invalidation=Math.max(price-1.5*f.atr, f.support<price?f.support:0);
    if(invalidation<=0||invalidation>=price)return wait("No valid paper invalidation level.");
    paperEntry={price,invalidation,at:o.trade.at};
  }
  if(exitAction(raw))paperEntry=null;
  if(experimental)lastExperimentalSellAt=now;
  return make(raw,reason);
}
