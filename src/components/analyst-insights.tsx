"use client";
import {useState} from "react";
import {OwnerAnalystData} from "./owner-analyst-data";
import type { NewsEvidence } from "../lib/studio/types";
import { analystReports } from "../lib/studio/analyst-insights";

export function AnalystInsights({symbol,news,now,loading=false}:{symbol:string;news:NewsEvidence|null|undefined;now:number;loading?:boolean}){
 const [lookup,setLookup]=useState<{symbol:string;status:"loading"|"ok"|"unavailable";reports:Pick<import("../lib/studio/types").NewsItem,"id"|"headline"|"source"|"publishedAt"|"url">[]}|null>(null);
 const active=lookup?.symbol===symbol?lookup:null;
 const reports=active?.status==="ok"?active.reports:analystReports(symbol,news,new Date(now));
 async function refresh(){
  if(active?.status==="loading")return;
  setLookup({symbol,status:"loading",reports:[]});
  try{
   const response=await fetch("/api/studio/analyst-reports?symbol="+encodeURIComponent(symbol),{cache:"no-store",signal:AbortSignal.timeout(15_000)});
   const data=await response.json();
   if(!response.ok||data.status!=="ok"||!Array.isArray(data.reports)||data.reports.length>12)throw Error();
   const rows=data.reports.filter((r:unknown):r is typeof reports[number]=>{
    if(!r||typeof r!=="object")return false;
    const v=r as Record<string,unknown>;
    return ["id","headline","source","publishedAt","url"].every(k=>typeof v[k]==="string")&&typeof v.url==="string"&&v.url.startsWith("https://")&&Number.isFinite(Date.parse(String(v.publishedAt)));
   });
   setLookup({symbol,status:"ok",reports:rows});
  }catch{setLookup({symbol,status:"unavailable",reports:[]});}
 }
 return <section className="panel p-5 space-y-4" aria-label="Analyst insights">
  <h2 className="text-lg font-semibold">Analyst insights</h2>
  <OwnerAnalystData symbol={symbol}/>
  <p className="muted text-sm">Provider lookups are owner-only and run only when you request them. Finnhub recommendation history is an aggregate of analyst ratings, not individual price forecasts. SentiSense price targets and named-analyst accuracy remain optional and unavailable until a permanent free account, permitted API access and a private API key are verified. No trial or paid plan will be activated. Historical accuracy is shown only after at least five matured forecasts can be matched to split-adjusted closing prices.</p>
  <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Recent analyst rating and price-target reports</h3><button type="button" className="control" disabled={active?.status==="loading"} onClick={()=>void refresh()}>Check issuer reports</button></div>
  {active?.status==="unavailable"&&<p role="status" className="muted">Issuer-specific check unavailable. Showing existing verified reports, if any.</p>}
  {(loading||active?.status==="loading")?<p role="status">Checking available news…</p>:reports.length?<ul className="space-y-3">{reports.map(report=><li key={report.id}><a className="studio-link" href={report.url!} target="_blank" rel="noreferrer">{report.headline}</a><p className="studio-meta">{report.source} · {report.publishedAt.slice(0,10)}</p></li>)}</ul>:<p className="muted">No verified issuer-linked rating or target reports in the available recent feed.</p>}
  <p className="studio-meta">Source: Alpaca News · latest bounded 72-hour reporting window. Ratings are opinions and are not included in the research score until reliable consensus and historical validation are available.</p>
 </section>;
}
