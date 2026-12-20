"use client";
import {useState,type ReactNode} from "react";

export type StockTab={key:string;label:string;show:boolean;node:ReactNode};
/** One card whose body changes with the tab, like the card under the Movers chart. */
export function StockTabCard({tabs,initialTab}:{tabs:StockTab[];initialTab?:string}){
 const shown=tabs.filter(t=>t.show),[pick,setPick]=useState(initialTab??shown[0]?.key);
 const open=shown.find(t=>t.key===pick)??shown[0];
 if(!open)return null;
 return <section id="company-research" className="stock-tab-card" aria-label="Company research">
  <nav className="stock-tab-nav" aria-label="Company research sections">{shown.map(t=><button key={t.key} type="button" aria-pressed={t.key===open.key} onClick={()=>setPick(t.key)}>{t.label}</button>)}</nav>
  <div className="stock-tab-body" key={open.key}>{open.node}</div>
 </section>;
}
