import {exactHoldingTicker,type PortfolioMarketDay} from "@/lib/portfolio-delayed";

const eatClock = new Intl.DateTimeFormat("en-GB", {
  timeZone:"Africa/Nairobi", hour:"2-digit", minute:"2-digit", hourCycle:"h23",
});
type Provenance={kind:"retained"|"completed"; dateTime:string; text:string};
type MarketMove={bps:number;provenance?:Provenance};

export function holdingMarketMove(day:PortfolioMarketDay|null|undefined,label:string):MarketMove|undefined {
  const ticker=exactHoldingTicker(label);
  if (!ticker || !day) return;
  const bps=Object.hasOwn(day.changes,ticker)?day.changes[ticker]:undefined;
  if (bps!==undefined && day.kind==="live") {
    const asOf=day.retainedAsOf?.[ticker];
    return {bps,provenance:asOf ? {kind:"retained",dateTime:asOf,text:"Last quote "+eatClock.format(new Date(asOf))+" EAT"} : undefined};
  }
  const session=day.kind==="completed" ? day.session : day.completedFallback?.session;
  const close=day.kind==="completed" ? bps : day.completedFallback && Object.hasOwn(day.completedFallback.changes,ticker) ?
    day.completedFallback.changes[ticker] : undefined;
  if (session&&close!==undefined) return {
    bps:close,provenance:{kind:"completed",dateTime:session,text:"Previous close "+session},
  };
}

export function MarketMoveAttribution({provenance,className}:{
  provenance?:Provenance;className?:string;
}){
  if (!provenance) return null;
  return <small className={className} data-move-basis={provenance.kind}><time dateTime={provenance.dateTime}>{provenance.text}</time></small>;
}
