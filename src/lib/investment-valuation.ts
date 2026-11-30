import type {ActualInvestment} from "./actual-investment";
import type {AlpacaQuote} from "./market/alpaca";
function positive(value:unknown):number|null {
  if(typeof value!=="number" && (typeof value!=="string" || !/^\d+(?:\.\d+)?$/.test(value.trim()))) return null;
  const n=Number(value);
  return Number.isFinite(n)&&n>0?n:null;
}
export function valueInvestment(holdings:ActualInvestment["holdings"],quotes:Record<string,AlpacaQuote>){
  const positions=holdings.map(row=>{
    const shares=positive(row.shares_displayed);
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
