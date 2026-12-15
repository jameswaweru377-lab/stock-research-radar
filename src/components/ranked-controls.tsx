"use client";
import {useRouter} from "next/navigation";
import {TerminalDropdown} from "./terminal-dropdown";
import type {RankedQuery,RankedSort} from "../lib/market/ranked-list";

const sorts:[string,string,RankedSort,"asc"|"desc"][]=[
 ["score-desc","Quality Rank (High → Low)","score","desc"],["score-asc","Quality Rank (Low → High)","score","asc"],
 ["change-desc","Last Day (High → Low)","change","desc"],["change-asc","Last Day (Low → High)","change","asc"],
 ["since-desc","Since Rank (High → Low)","since","desc"],["pe-asc","P/E (Low → High)","pe","asc"],
 ["growth-desc","Revenue Growth (High → Low)","growth","desc"],["trend-desc","12 Month Trend (High → Low)","trend","desc"],
 ["symbol-asc","Symbol (A → Z)","symbol","asc"]];
const minRanks:[number,string][]=[[0,"All Ranks"],[50,"Top half (50+)"],[70,"70 and above"],[80,"80 and above"],[90,"Top 10% (90+)"]];

function url(q:RankedQuery,changes:Partial<RankedQuery>){
 const n={...q,...changes,page:1},p=new URLSearchParams();
 if(n.q)p.set("q",n.q);if(n.industry)p.set("industry",n.industry);if(n.min)p.set("min",String(n.min));
 if(n.flagged)p.set("flagged","1");if(n.sort!=="score")p.set("sort",n.sort);if(n.dir!=="desc")p.set("dir",n.dir);
 const s=p.toString();return "/ranked"+(s?"?"+s:"");
}


/** Filter and sort menus. Changing one loads the new list straight away. */
export function RankedControls({query,industries}:{query:RankedQuery;industries:string[]}){
 const router=useRouter();
 const go=(changes:Partial<RankedQuery>)=>router.push(url(query,changes));
 const sortValue=sorts.find(s=>s[2]===query.sort&&s[3]===query.dir)?.[0]??"";
 return <div className="rk-filters">
  <div className="rk-menu-wrap rk-industry-menu"><TerminalDropdown label="Industry" value={query.industry} options={[{value:"",label:"All Industries"},...industries.map(i=>({value:i,label:i}))]} onChange={industry=>go({industry})}><span className="rk-menu-label">{query.industry||"All Industries"}</span></TerminalDropdown></div>
  <div className="rk-menu-wrap rk-size-menu"><TerminalDropdown label="Company size" value="" options={[{value:"",label:"All Sizes"}]} onChange={()=>{}} menuDescription="Market-cap data is not available in the ranking snapshot. Size filtering is unavailable."><span className="rk-menu-label">All Sizes</span></TerminalDropdown></div>
  <div className="rk-menu-wrap rk-rank-menu"><TerminalDropdown label="Minimum rank" value={String(query.min)} options={minRanks.map(([value,label])=>({value:String(value),label}))} onChange={value=>go({min:Number(value)})}><span className="rk-menu-label">{minRanks.find(([value])=>value===query.min)?.[1]??"All Ranks"}</span></TerminalDropdown></div>
  <span className="rk-filter-gap"/>
  <div className="rk-menu-wrap rk-sort-menu"><TerminalDropdown label="Sort by" value={sortValue} options={[...(sortValue===""?[{value:"",label:"Custom"}]:[]),...sorts.map(([value,label])=>({value,label}))]} onChange={value=>{const s=sorts.find(x=>x[0]===value);if(s)go({sort:s[2],dir:s[3]});}}><span className="rk-menu-label"><span className="rk-sort-prefix">Sort:</span> {sorts.find(([v])=>v===sortValue)?.[1]??"Custom"}</span></TerminalDropdown></div>
  <button type="button" className="rk-icon-button" aria-label="Show only stocks with notes" aria-pressed={query.flagged} title="Only stocks with notes since the ranking date" onClick={()=>go({flagged:!query.flagged})}>
   <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/></svg></button>
 </div>;
}
