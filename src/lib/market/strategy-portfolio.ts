import type { ChartBar } from "./chart-intervals";

export type PortfolioSettings = {
 startingCapital: number;
 positionPct: number;
 maxPositions: number;
 maxExposurePct: number;
 maxSectorPct: number;
 stopPct: number;
 targetPct: number;
 halfSpreadBps: number;
 slippageBps: number;
 commissionBps: number;
 sectors: Record<string, string>;
};

export const defaultPortfolioSettings: PortfolioSettings = {
 startingCapital: 10_000,
 positionPct: 10,
 maxPositions: 8,
 maxExposurePct: 80,
 maxSectorPct: 30,
 stopPct: 5,
 targetPct: 10,
 halfSpreadBps: 2,
 slippageBps: 2,
 commissionBps: 2,
 sectors: {},
};

export type PortfolioSignal = { symbol: string; entryAt: string; exitAt: string };
type Position = PortfolioSignal & { sector: string; quantity: number; entryPrice: number; entryReference: number; openingCost: number; mark: number };
type ExitReason = "time" | "stop" | "target" | "gap stop" | "gap target";
type ClosedPosition = PortfolioSignal & {
 entryPrice: number; exitPrice: number; quantity: number; netPnl: number; returnPct: number; reason: ExitReason;
};
type EquityPoint = { date: string; equity: number; pnl: number; exposurePct: number };

export function validPortfolioSettings(settings: PortfolioSettings): boolean {
 const positivePct = (value: number) => Number.isFinite(value) && value > 0 && value <= 100;
 const { startingCapital, maxPositions, positionPct, maxExposurePct, maxSectorPct, stopPct, targetPct } = settings;
 return Number.isFinite(startingCapital) && startingCapital >= 100 && startingCapital <= 100_000_000 &&
  Number.isInteger(maxPositions) && maxPositions >= 1 && maxPositions <= 25 &&
  [positionPct, maxExposurePct, maxSectorPct, stopPct, targetPct].every(positivePct) &&
  [settings.halfSpreadBps, settings.slippageBps, settings.commissionBps].every(bps=>Number.isFinite(bps) && bps >= 0 && bps <= 100);
}

const marketDay = (timestamp: string) => timestamp.slice(0, 10);
const average = (values: number[]) => values.length ? values.reduce((total, value)=>total+value, 0)/values.length : null;

export function simulateStrategyPortfolio(histories: ReadonlyMap<string, ChartBar[]>, signals: PortfolioSignal[], firstSession: string, settings: PortfolioSettings) {
 if (!validPortfolioSettings(settings)) throw new Error("Portfolio assumptions are outside the supported ranges.");
 const priceFriction = (settings.halfSpreadBps+settings.slippageBps)/10_000;
 const commission = settings.commissionBps/10_000;
 const market = new Map<string, Map<string, ChartBar>>();
 const entriesByDay = new Map<string, PortfolioSignal[]>();
 for (const [symbol, bars] of histories) {
  for (const bar of bars) {
   const day = marketDay(bar.timestamp);
   if (day < firstSession) continue;
   const dayBars = market.get(day)??new Map<string, ChartBar>();
   dayBars.set(symbol, bar);
   market.set(day, dayBars);
  }
 }
 for (const signal of signals) {
  const day=marketDay(signal.entryAt);
  const entries=entriesByDay.get(day)??[];
  entries.push(signal);
  entriesByDay.set(day, entries);
 }
 const open = new Map<string, Position>();
 const trades: ClosedPosition[] = [];
 const equityCurve: EquityPoint[] = [];
 let cash = settings.startingCapital, priorEquity = cash, peak = cash, maxDrawdownPct = 0;
 const missingMarks:string[]=[];
 let daysInvested = 0;

 function close(position:Position, fillAt:string, reference:number, reason:ExitReason) {
  const exitPrice = reference*(1-priceFriction);
  const proceeds = position.quantity*exitPrice*(1-commission);
  const netPnl = proceeds-position.openingCost;
  cash += proceeds;
  trades.push({
   symbol:position.symbol, entryAt:position.entryAt, exitAt:fillAt, entryPrice:position.entryPrice,
   exitPrice, quantity:position.quantity, netPnl, returnPct:netPnl/position.openingCost*100, reason,
  });
  open.delete(position.symbol);
 }

 for (const [day, dayBars] of [...market].sort(([left],[right])=>left.localeCompare(right))) {
  const wasInvested = open.size>0;
  for (const position of open.values()) {
   const bar=dayBars.get(position.symbol);
   if (!bar) {missingMarks.push(position.symbol+" "+day);continue;}
   position.mark=bar.open;
   const stop = position.entryReference*(1-settings.stopPct/100);
   const target = position.entryReference*(1+settings.targetPct/100);
   if (bar.open<=stop) close(position,bar.timestamp,bar.open,"gap stop");
   else if (bar.open>=target) close(position,bar.timestamp,target,"gap target");
  }

  for (const signal of (entriesByDay.get(day)??[]).sort((a,b)=>a.symbol.localeCompare(b.symbol))) {
   const bar=dayBars.get(signal.symbol);
   if (!bar || open.has(signal.symbol) || open.size>=settings.maxPositions) continue;
   const sector=Object.hasOwn(settings.sectors,signal.symbol)?settings.sectors[signal.symbol]:"Unclassified";
   const positions=[...open.values()];
   const markedExposure=positions.reduce((sum,position)=>sum+position.quantity*position.mark,0);
   const sectorExposure=positions.filter(position=>position.sector===sector).reduce((sum,position)=>sum+position.quantity*position.mark,0);
   const equity=cash+markedExposure;
   const available=Math.min(cash,equity*settings.positionPct/100,equity*settings.maxExposurePct/100-markedExposure,equity*settings.maxSectorPct/100-sectorExposure);
   if (available<=0) continue;
   const entryPrice=bar.open*(1+priceFriction);
   open.set(signal.symbol,{
    ...signal,sector,entryPrice,entryReference:bar.open,mark:bar.open,quantity:available/(entryPrice*(1+commission)),openingCost:available,
   });
   cash-=available;
  }

  if (wasInvested||open.size>0) daysInvested++;
  for (const position of open.values()) {
   const bar=dayBars.get(position.symbol);
   if (!bar) continue;
   const stop=position.entryReference*(1-settings.stopPct/100);
   const target=position.entryReference*(1+settings.targetPct/100);
   // Daily OHLC cannot order both thresholds within one session. Use the stop first.
   if (bar.low<=stop) close(position,bar.timestamp,stop,"stop");
   else if (bar.high>=target) close(position,bar.timestamp,target,"target");
   else if (day>=marketDay(position.exitAt)) close(position,bar.timestamp,bar.close,"time");
   else position.mark=bar.close;
  }

  const exposure=[...open.values()].reduce((sum,position)=>sum+position.quantity*position.mark,0);
  const equity=cash+exposure;
  peak=Math.max(peak,equity);
  maxDrawdownPct=Math.max(maxDrawdownPct,(peak-equity)/peak*100);
  equityCurve.push({date:day,equity,pnl:equity-priorEquity,exposurePct:equity>0?exposure/equity*100:0});
  priorEquity=equity;
 }

 const dailyReturns=equityCurve.map((point,index)=>point.pnl/(equityCurve[index-1]?.equity??settings.startingCapital));
 const dailyMean=average(dailyReturns);
 const stddev=dailyMean===null?0:Math.sqrt(average(dailyReturns.map(value=>(value-dailyMean)**2))??0);
 const downside=Math.sqrt(average(dailyReturns.map(value=>Math.min(value,0)**2))??0);
 const wins=trades.filter(trade=>trade.netPnl>0),losses=trades.filter(trade=>trade.netPnl<0);
 const grossProfit=wins.reduce((sum,trade)=>sum+trade.netPnl,0),grossLoss=-losses.reduce((sum,trade)=>sum+trade.netPnl,0);
 const finalEquity=equityCurve.at(-1)?.equity??settings.startingCapital;
 const elapsedYears=equityCurve.length>1?(Date.parse(equityCurve.at(-1)!.date)-Date.parse(equityCurve[0].date))/(365.25*86_400_000):0;
 const monthly=new Map<string,number>();
 for (const point of equityCurve) {
  const month=point.date.slice(0,7);
  monthly.set(month,(monthly.get(month)??0)+point.pnl);
 }

 return {
  missingMarks, trades, equityCurve, monthlyPnl:[...monthly].map(([month,pnl])=>({month,pnl})), finalEquity, cash,
  cagrPct:elapsedYears>0?((finalEquity/settings.startingCapital)**(1/elapsedYears)-1)*100:null,
  maxDrawdownPct, sharpe:stddev>0&&dailyMean!==null?dailyMean/stddev*Math.sqrt(252):null,
  sortino:downside>0&&dailyMean!==null?dailyMean/downside*Math.sqrt(252):null,
  profitFactor:grossLoss>0?grossProfit/grossLoss:null,
  expectancy:average(trades.map(trade=>trade.netPnl)),
  winRatePct:trades.length?wins.length/trades.length*100:null,
  averageWin:average(wins.map(trade=>trade.netPnl)), averageLoss:average(losses.map(trade=>trade.netPnl)),
  exposurePct:average(equityCurve.map(point=>point.exposurePct)),
  timeInMarketPct:equityCurve.length?daysInvested/equityCurve.length*100:null,
 };
}
