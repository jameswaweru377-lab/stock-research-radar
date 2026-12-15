"use client";
import type {ReactNode} from "react";
import layout from "./overview-layout.module.css";

export type OverviewSlots={paper?:ReactNode;market?:ReactNode;attention?:ReactNode;ranked?:ReactNode};
/** Overview layout: paper practice figure, market card, then attention and ranked cards. */
export function InvestmentOverview({paper,market,attention,ranked}:OverviewSlots={}){
  return <div className={layout.stack} data-reference-investment>
    <div className={layout.kpis} data-single>{paper}</div>
    {market&&<div className={layout.main} data-single>{market}</div>}
    <div className={layout.trio}>{attention}{ranked}</div>
  </div>;
}
