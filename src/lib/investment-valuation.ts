import type {ActualInvestment} from "./actual-investment";
import type {AlpacaQuote} from "./market/alpaca";
function positive(value:unknown):number|null {
  if(typeof value!=="number" && (typeof value!=="string" || !/^\d+(?:\.\d+)?$/.test(value.trim()))) return null;
  const n=Number(value);
  return Number.isFinite(n)&&n>0?n:null;
}
type Holding=ActualInvestment["holdings"][number];
/** Google Finance shows rounded share counts (0.005 for 0.00534 shares), and the
 * data contract forbids valuing a holding from that rounded figure alone. When the
 * holding's own purchase cost and average price imply a count that rounds to the
 * displayed one, use the implied count; otherwise keep the displayed count. */
export function holdingShares(row:Holding):number|null{
  const displayed=positive(row.shares_displayed);
  if(displayed===null)return null;
  const decimals=/\.(\d+)$/.exec(String(row.shares_displayed).trim())?.[1].length??0;
  const cost=positive(row.purchase_cost_usd),average=positive(row.avg_purchase_price_usd);
  if(decimals===0||cost===null||average===null)return displayed;
  const implied=cost/average;
  // Allow half a display step plus the cent rounding in cost and average price.
  const slack=0.5*10**-decimals+0.005*(1+displayed)/average;
  return Math.abs(implied-displayed)<=slack?implied:displayed;
}
export function valueInvestment(holdings:ActualInvestment["holdings"],quotes:Record<string,AlpacaQuote>){
  const positions=holdings.map(row=>{
    const shares=holdingShares(row);
    const ticker=typeof row.ticker==="string"?row.ticker.toUpperCase().trim():"";
    const q=Object.hasOwn(quotes,ticker)?quotes[ticker]:undefined;
    const price=positive(q?.price);
    const asOf=q&&typeof q.asOf==="string"&&Number.isFinite(Date.parse(q.asOf))?q.asOf:null;
    const prev=positive(q?.previousClose);
    const value=shares!==null&&price!==null&&asOf?shares*price:null;
    const prior=shares!==null&&prev!==null&&value!==null?shares*prev:null;
    return {price:asOf?price:null,asOf,value,prior};
  });
  const covered=positions.filter(p=>p.value!==null).length;
  const total=covered===positions.length?positions.reduce((sum,p)=>sum+(p.value??0),0):null;
  const prior=positions.every(p=>p.prior!==null)?positions.reduce((sum,p)=>sum+(p.prior??0),0):null;
  const costs = holdings.map(row => positive(row.purchase_cost_usd));
  const costBasis = costs.every(cost => cost !== null)
    ? costs.reduce<number>((sum, cost) => sum + (cost ?? 0), 0)
    : null;
  const profitLoss = total !== null && costBasis !== null && costBasis > 0 ? total - costBasis : null;
  const totalReturn = profitLoss !== null && costBasis !== null ? profitLoss / costBasis * 100 : null;
  return {positions,covered,total,profitLoss,totalReturn,dailyChange:total!==null&&prior!==null?total-prior:null,dailyReturn:total!==null&&prior!==null&&prior>0?(total/prior-1)*100:null};
}
