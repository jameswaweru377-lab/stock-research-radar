import type {MarketContext} from "../lib/facts";
import {formatFact,factProvenance} from "../lib/facts/format";
export function MarketFactsStrip({context,sector}:{context?:MarketContext;sector?:string}){
 const values=[["S&P 500 · SPY",context?.spy],["Nasdaq · QQQ",context?.qqq],...(sector?[[sector,context?.sectors[sector]] as const]:[])] as const;
 return <section aria-label="Saved session market direction" className="terminal-market-reference">{values.map(([label,value])=><div key={label} title={factProvenance(value)}><p>{label}</p><strong>{formatFact(value)}</strong><small className="muted block">{value?.asOf??"Time unavailable"} · {value?.source??"Saved listings"}</small></div>)}</section>;
}
