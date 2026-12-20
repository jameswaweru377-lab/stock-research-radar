import type {Holding} from "./personal-holdings";

type DisplayCurrency = "USD" | "KES";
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

// The flooring keeps stationary / unknown moves visible without presenting those as measured losses or gains.
export function portfolioHeatmapWeights(rows:readonly Holding[]) {
  const max = Math.max(1,...rows.map(row=>Math.abs(row.appChangeBps ?? 0)));
  const floor = Math.max(1,max * .015);
  return rows.map(row=>{
    const value = row.appChangeBps;
    const tone = value === undefined ? "unknown" : value > 0 ? "up" : value < 0 ? "down" : "flat";
    return {row,weight:Math.max(floor,Math.abs(value ?? 0)),tone};
  }).sort((a,b)=>b.weight-a.weight || Number(a.tone==="unknown")-Number(b.tone==="unknown"));
}
