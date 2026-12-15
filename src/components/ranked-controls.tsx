"use client";
import {useRouter} from "next/navigation";
import type {RankedQuery,RankedSort} from "../lib/market/ranked-list";

const sorts:[string,string,RankedSort,"asc"|"desc"][]=[
 ["score-desc","Quality Rank (High → Low)","score","desc"],["score-asc","Quality Rank (Low → High)","score","asc"],
 ["change-desc","Last Day (High → Low)","change","desc"],["change-asc","Last Day (Low → High)","change","asc"],
 ["since-desc","Since Rank (High → Low)","since","desc"],["pe-asc","P/E (Low → High)","pe","asc"],
 ["growth-desc","Revenue Growth (High → Low)","growth","desc"],["trend-desc","12 Month Trend (High → Low)","trend","desc"],
 ["symbol-asc","Company (A → Z)","symbol","asc"]];
const minRanks:[number,string][]=[[0,"All Ranks"],[50,"Top half (50+)"],[70,"70 and above"],[80,"80 and above"],[90,"Top 10% (90+)"]];

function url(q:RankedQuery,changes:Partial<RankedQuery>){
 const n={...q,...changes,page:1},p=new URLSearchParams();
 if(n.q)p.set("q",n.q);if(n.industry)p.set("industry",n.industry);if(n.min)p.set("min",String(n.min));
 if(n.flagged)p.set("flagged","1");if(n.sort!=="score")p.set("sort",n.sort);if(n.dir!=="desc")p.set("dir",n.dir);
 const s=p.toString();return "/ranked"+(s?"?"+s:"");
}
const Chevron=()=><svg className="rk-chevron" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>;

/** Filter and sort menus. Changing one loads the new list straight away. */
export function RankedControls({query,industries}:{query:RankedQuery;industries:string[]}){
 const router=useRouter();
 const go=(changes:Partial<RankedQuery>)=>router.push(url(query,changes));
 const sortValue=sorts.find(s=>s[2]===query.sort&&s[3]===query.dir)?.[0]??"";
 return <div className="rk-filters">
  <label className="rk-select"><span className="sr-only">Industry</span>
   <select value={query.industry} onChange={e=>go({industry:e.target.value})}><option value="">All Industries</option>{industries.map(i=><option key={i} value={i}>{i}</option>)}</select><Chevron/></label>
  <label className="rk-select" title="Company size is not part of the ranking data yet"><span className="sr-only">Company size</span>
   <select disabled value=""><option value="">All Sizes</option></select><Chevron/></label>
  <label className="rk-select"><span className="sr-only">Minimum rank</span>
   <select value={String(query.min)} onChange={e=>go({min:Number(e.target.value)})}>{minRanks.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><Chevron/></label>
  <span className="rk-filter-gap"/>
  <label className="rk-select rk-sort"><span>Sort:</span>
   <select value={sortValue} aria-label="Sort by" onChange={e=>{const s=sorts.find(x=>x[0]===e.target.value);if(s)go({sort:s[2],dir:s[3]});}}>{sortValue===""&&<option value="">Custom</option>}{sorts.map(([v,l])=><option key={v} value={v}>{l}</option>)}</select><Chevron/></label>
  <button type="button" className="rk-icon-button" aria-label="Show only stocks with notes" aria-pressed={query.flagged} title="Only stocks with notes since the ranking date" onClick={()=>go({flagged:!query.flagged})}>
   <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg></button>
 </div>;
}
