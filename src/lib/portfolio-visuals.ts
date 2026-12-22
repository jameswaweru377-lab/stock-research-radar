import {estimateSnapshotChange,withTotals,type Holding} from "./personal-holdings";
import {businessKind,type BusinessKind} from "./business-color";
import {exactHoldingTicker} from "./portfolio-delayed";
import {heatScale} from "./market/heat-tone";

export type DisplayCurrency = "USD" | "KES";
const usdPlain = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"});
const usdSigned = new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",signDisplay:"exceptZero"});
const kesPlain = new Intl.NumberFormat("en-KE",{style:"currency",currency:"KES"});
const kesSigned = new Intl.NumberFormat("en-KE",{style:"currency",currency:"KES",signDisplay:"exceptZero"});

export function formatHoldingMoney(cents:number,currency:DisplayCurrency,kesPerUsd:number|null,signed=false) {
  if (!Number.isFinite(cents)) return "Unavailable";
  if (currency === "USD") return (signed ? usdSigned : usdPlain).format(cents / 100);
  if (kesPerUsd === null || !Number.isFinite(kesPerUsd) || kesPerUsd <= 0) return "KES unavailable";
  return (signed ? kesSigned : kesPlain).format(cents / 100 * kesPerUsd);
}

// Separate unknown identities; only the same exact ticker is combined.
export function portfolioHeatmapWeights(rows:readonly Holding[],marketBps?:Readonly<Record<string,number>>,
  liveGainBps?:(parts:readonly Holding[])=>number|undefined) {
  const groups=new Map<string,Holding[]>();
  for (const row of rows) {
    const ticker=exactHoldingTicker(row.label);
    const id=ticker?"ticker:"+ticker:"label:"+row.account+"|"+row.label;
    groups.set(id,[...groups.get(id)??[],row]);
  }
  const entries=[...groups].map(([id,parts])=>{
    const accounts=[...new Set(parts.map(row=>row.account))];
    if(parts.length===1 && marketBps===undefined && !liveGainBps) return {id,row:parts[0],accounts};
    const change=marketBps===undefined&&!liveGainBps?estimateSnapshotChange(parts):null;
    const symbol=exactHoldingTicker(parts[0].label);
    const marketChange=marketBps && symbol && Object.hasOwn(marketBps,symbol) ? marketBps[symbol] : undefined;
    const appChangeBps=liveGainBps ? liveGainBps(parts) : marketBps===undefined ? (change===null?undefined:Math.round(change.changeRate*10_000)) : marketChange;
    const row:Holding={account:accounts.join(", "),label:parts[0].label,shares:null,valueCents:withTotals(parts).total,
      ...(appChangeBps===undefined?{}:{appChangeBps})};
    return {id,row,accounts};
  });
  const max=Math.max(1,...entries.map(({row})=>Math.abs(row.appChangeBps??0)));
  const floor=Math.max(1,max*.015);
  return entries.map(({id,row,accounts})=>{
    const value=row.appChangeBps;
    const tone=value===undefined?"unknown":value>0?"up":value<0?"down":"flat";
    return {id,row,accounts,weight:Math.max(floor,Math.abs(value??0)),tone};
  }).sort((a,b)=>b.weight-a.weight || Number(a.tone==="unknown")-Number(b.tone==="unknown"));
}

/** Compact label only; keep the full imported decimal for all calculations and edits. */
export function formatHoldingShares(shares:string|null) {
 if(shares===null)return "Unknown";
 const [whole,fraction=""]=shares.split(".");
 let hundredths=BigInt(whole||"0")*100n+BigInt(fraction.padEnd(2,"0").slice(0,2));
 if(fraction.length>2 && fraction[2]>="5")hundredths+=1n;
 if(hundredths===0n&&/[1-9]/.test(shares))return "<0.01";
 const tail=String(hundredths%100n).padStart(2,"0").replace(/0+$/,"");
 return (hundredths/100n).toLocaleString("en-US")+(tail?"."+tail:"");
}

type HoldingHeatSlot=ReturnType<typeof portfolioHeatmapWeights>[number];

/** Group only existing consolidated slots. Do not turn yesterday's fallback
 * into today's group return, and never infer a ticker from a free-text label. */
export function groupPortfolioHeatmap(slots:readonly HoldingHeatSlot[],metadata?:Readonly<Record<string,BusinessKind>>) {
  const scale=heatScale(slots.map(slot=>slot.row.appChangeBps===undefined?null:slot.row.appChangeBps/100));
  const groups=new Map<BusinessKind,HoldingHeatSlot[]>();
  for(const slot of slots){
    const ticker=exactHoldingTicker(slot.row.label);
    const kind=ticker?(metadata&&Object.hasOwn(metadata,ticker)?metadata[ticker]:businessKind(ticker)):"rest";
    // Same bounded area scale as Watchlist; unreadable minuscule tiles are avoided.
    const weight=1+3*Math.sqrt(Math.min(1,Math.abs(slot.row.appChangeBps??0)/100/scale));
    groups.set(kind,[...(groups.get(kind)??[]),{...slot,weight}]);
  }
  return {scale,groups:[...groups].map(([kind,slots])=>{
    const comparable=slots.flatMap(slot=>slot.row.appChangeBps===undefined?[]:[slot.row.appChangeBps]);
    const bps=comparable.length?comparable.reduce((sum,value)=>sum+value,0)/comparable.length:undefined;
    return {kind,slots,bps,priced:comparable.length,weight:slots.reduce((sum,slot)=>sum+slot.weight,0)};
  }).sort((a,b)=>b.weight-a.weight||a.kind.localeCompare(b.kind))};
}
