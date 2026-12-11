import type {MarketContext} from "../lib/facts";
import {formatFact,factProvenance} from "../lib/facts/format";
/** "Fri 11 Dec, 15:00 EAT" for a time; "Thu 10 Dec" for a session date. */
export function readableAsOf(at:string){
 const day=/^\d{4}-\d{2}-\d{2}$/.test(at),when=new Date(day?at+"T12:00:00Z":at);
 if(!Number.isFinite(when.valueOf()))return at;
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:day?"UTC":"Africa/Nairobi",weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(when).map(x=>[x.type,x.value]));
 return p.weekday+" "+p.day+" "+p.month+(day?"":", "+p.hour+":"+p.minute+" EAT");
}
export function MarketFactsStrip({context,sector}:{context?:MarketContext;sector?:string}){
 const values=[["S&P 500 · SPY",context?.spy],["Nasdaq · QQQ",context?.qqq],...(sector?[[sector,context?.sectors[sector]] as const]:[])] as const;
 return <section aria-label="Saved session market direction" className="terminal-market-reference">{values.map(([label,value])=><div key={label} title={factProvenance(value)}><p>{label}</p><strong>{formatFact(value)}</strong><small className="muted block">{value?.asOf?readableAsOf(value.asOf):"Time unavailable"} · {value?.source??"Saved listings"}</small></div>)}</section>;
}
