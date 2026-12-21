"use client";
import {useCurrency} from "./currency";
import {shortCompanyName} from "../lib/market/company-name";
import {CompanyLogo} from "./company-logo";
import type {WhyTag} from "./use-why-scan";
import type {MarketMover} from "../lib/market/alpaca-movers";

const whyText=(tag:WhyTag|undefined,row:MarketMover)=>{
  const filing=row.facts?.risk?.recent?.[0],news=row.facts?.news?.status==="ok"?row.facts.news.links[0]:undefined;
  return news?.title??(filing?"New SEC filing: "+filing.label:tag?.kind==="news"?tag.detail.replace(/ \([^()]*UTC\).*$/,""):tag?.kind==="sec"?tag.detail:"No clear reason found");
};
/** A news story or company filing was found for this move. */
export const hasReason=(row:MarketMover,tag:WhyTag|undefined)=>Boolean(row.facts?.risk?.recent?.length)||row.facts?.news?.status==="ok"&&row.facts.news.links.length>0||tag?.kind==="news"||tag?.kind==="sec";
/** The five biggest falls and rises, side by side. Bar length follows the size of the move. */
export function MoverSides({gainers,losers,whyTags={},loading=false,hideWhy=false,empty="No moves to show right now.",selected,onSelect,titles=["Falling","Rising"],limit=3}:{limit?:number;titles?:readonly [string,string];hideWhy?:boolean;empty?:string;gainers:MarketMover[];losers:MarketMover[];whyTags?:Record<string,WhyTag>;loading?:boolean;selected?:string|null;onSelect:(symbol:string)=>void}){
  const {format}=useCurrency();
  const top=(rows:MarketMover[],up:boolean)=>rows.filter(row=>up?row.percentChange>0:row.percentChange<0).sort((a,b)=>Math.abs(b.percentChange)-Math.abs(a.percentChange)).slice(0,limit);
  const sides=[["down",titles[0],top(losers,false)],["up",titles[1],top(gainers,true)]] as const;
  const max=Math.max(1,...sides.flatMap(([,,rows])=>rows.map(row=>Math.abs(row.percentChange))));
  if(!sides.some(([,,rows])=>rows.length))return <p className="d-block d-note" role="status">{loading?"Loading today’s moves…":empty}</p>;
  return <div className="mover-sides">{sides.map(([side,title,rows])=><section key={side} data-side={side} aria-label={title}><h2>{title}</h2>
    {rows.length?<ol>{rows.map(row=><li key={row.symbol}><div><button type="button" aria-pressed={selected===row.symbol} onClick={()=>onSelect(row.symbol)} title={row.symbol+", "+format(row.price)+". Show a closer look below"} style={{width:(30+Math.abs(row.percentChange)/max*50).toFixed(1)+"%"}}><span>{shortCompanyName(row.name)}</span><CompanyLogo symbol={row.symbol} size={30}/></button><strong>{(row.percentChange>0?"+":"−")+Math.abs(row.percentChange).toFixed(1)+"%"}</strong></div>{!hideWhy&&<p>{whyText(whyTags[row.symbol],row)}</p>}</li>)}</ol>:<p>Nothing here right now.</p>}
  </section>)}</div>;
}
