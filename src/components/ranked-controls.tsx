"use client";
import {useRouter} from "next/navigation";
import {TerminalDropdown} from "./terminal-dropdown";
import type {RankedQuery,RankedSort} from "../lib/market/ranked-list";

const sorts:[string,string,RankedSort,"asc"|"desc"][]=[
 ["score-desc","Rank, best first","score","desc"],["score-asc","Rank, last first","score","asc"],
 ["change-desc","Biggest rise, last day","change","desc"],["change-asc","Biggest fall, last day","change","asc"],
 ["since-desc","Best since ranking","since","desc"],["pe-asc","Lowest P/E","pe","asc"],
 ["growth-desc","Fastest sales growth","growth","desc"],["trend-desc","Best 12 months","trend","desc"],
 ["symbol-asc","Ticker, A to Z","symbol","asc"]];
const minRanks:[number,string][]=[[0,"Any score"],[50,"Top half (50+)"],[70,"70 and above"],[80,"80 and above"],[90,"Top 10% (90+)"]];

function url(q:RankedQuery,changes:Partial<RankedQuery>){
 const n={...q,...changes,page:1},p=new URLSearchParams({view:"companies"});
 if(n.q)p.set("q",n.q);if(n.industry)p.set("industry",n.industry);if(n.min)p.set("min",String(n.min));
 if(n.flagged)p.set("flagged","1");if(n.all)p.set("all","1");if(n.sort!=="score")p.set("sort",n.sort);if(n.dir!=="desc")p.set("dir",n.dir);
 const s=p.toString();return "/ranked"+(s?"?"+s:"");
}


/** Filter and sort menus. Changing one loads the new list straight away. */
export function RankedControls({query,industries}:{query:RankedQuery;industries:string[]}){
 const router=useRouter();
 const go=(changes:Partial<RankedQuery>)=>router.push(url(query,changes));
 const sortValue=sorts.find(s=>s[2]===query.sort&&s[3]===query.dir)?.[0]??"";
 return <div className="rk-filters">
  <div className="rk-menu-wrap rk-industry-menu"><TerminalDropdown label="Industry" value={query.industry} options={[{value:"",label:"All industries"},...industries.map(i=>({value:i,label:i}))]} onChange={industry=>go({industry})}><span className="rk-menu-label">{query.industry||"All industries"}</span></TerminalDropdown></div>
  <div className="rk-menu-wrap rk-rank-menu"><TerminalDropdown label="Minimum rank" value={String(query.min)} options={minRanks.map(([value,label])=>({value:String(value),label}))} onChange={value=>go({min:Number(value)})}><span className="rk-menu-label">{minRanks.find(([value])=>value===query.min)?.[1]??"Any score"}</span></TerminalDropdown></div>
  <span className="rk-filter-gap"/>
  <div className="rk-menu-wrap rk-sort-menu"><TerminalDropdown label="Sort by" value={sortValue} options={[...(sortValue===""?[{value:"",label:"Custom"}]:[]),...sorts.map(([value,label])=>({value,label}))]} onChange={value=>{const s=sorts.find(x=>x[0]===value);if(s)go({sort:s[2],dir:s[3]});}}><span className="rk-menu-label"><span className="rk-sort-prefix">Sort:</span> {sorts.find(([v])=>v===sortValue)?.[1]??"Custom"}</span></TerminalDropdown></div>
  <button type="button" className="rk-icon-button" aria-label="Show only stocks with notes" aria-pressed={query.flagged} title="Only stocks with notes since the ranking date" onClick={()=>go({flagged:!query.flagged})}>
Only with notes</button>
 </div>;
}
