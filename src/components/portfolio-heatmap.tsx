"use client";
import {useState} from "react";
import {isCurrentPortfolioMark} from "@/lib/portfolio-delayed";
import type {PortfolioDelayedReading} from "./portfolio-delayed-prices";
import {place,size} from "./market-map";
import mapStyles from "./market-map.module.css";
import styles from "./portfolio-heatmap.module.css";
import {treemap} from "@/lib/market/market-map";
import {portfolioHeatmapWeights} from "@/lib/portfolio-visuals";
import type {Snapshot} from "@/lib/personal-holdings";

const percent = new Intl.NumberFormat("en-US",{style:"percent", signDisplay:"exceptZero", maximumFractionDigits:2});
export function PortfolioHeatmap({snapshot,delayed}: {snapshot:Snapshot;delayed:PortfolioDelayedReading}) {
  const [mode,setMode]=useState<"auto"|"market"|"snapshot">("auto");
  const eligible=Object.entries(delayed.marks).flatMap(([symbol,mark])=>
    mark.dayChangeBps!==undefined && isCurrentPortfolioMark(mark,delayed.now) ? [[symbol,mark.dayChangeBps] as const] : []);
  const market=mode==="market" || (mode==="auto" && eligible.length>0);
  const slots=portfolioHeatmapWeights(snapshot.rows,market?Object.fromEntries(eligible):undefined);
  const any=slots.some(s=>s.row.appChangeBps!==undefined);
  const weights = slots.map(s=>s.weight);
  const wide = treemap(weights,{x:0,y:0,w:1344,h:580});
  const tall = treemap(weights,{x:0,y:0,w:358,h:1100});
  return <section className={"d-block " + styles.panel}>
    <div className={styles.head}><div className={styles.heading}><h2 className="d-h2">Holdings heatmap</h2><details className={styles.info}><summary aria-label="About heatmap prices and changes">i</summary><div className={styles.infoBody}><p>Market day uses Alpaca SIP prices delayed by 15 minutes, checked up to once a minute while this tab is visible during the regular session. Moves compare with the prior session close and are not adjusted for corporate actions.</p><p>Saved snapshot uses your app-reported changes. The same ticker across accounts is combined using estimated starting values. Bigger tiles show bigger moves.</p></div></details></div><div className={styles.modes} role="group" aria-label="Heatmap period"><button type="button" aria-pressed={market} onClick={()=>setMode("market")}>Market day</button><button type="button" aria-pressed={!market} onClick={()=>setMode("snapshot")}>Saved snapshot</button></div></div>
    <p className="d-note">{market?"15-minute delayed price change versus the prior session’s close. Not adjusted for corporate actions.":<>Saved snapshot · <time dateTime={snapshot.day}>{snapshot.day}</time>. Combined changes use estimated starting values.</>} Bigger tiles show bigger moves.</p>
    {!any ? <p className="d-note">{market?"No market moves available yet. Switch to Saved snapshot to see your recorded changes.":"Add app-reported changes to see the saved heatmap."}</p> : <>
    <div className={mapStyles.map + " " + styles.map} role="list" aria-label={market ? "Market day changes" : "App-reported holding changes"}>
      {slots.map(({id,row,tone},i)=>{
        const change = row.appChangeBps === undefined ? "Not reported" : percent.format(row.appChangeBps / 10_000);
        const details = row.label + ", " + row.account + ": " + change;
        const strength = Math.min(3,Math.floor(Math.abs(row.appChangeBps ?? 0)/1000));
        return <div key={id} role="listitem" title={details} aria-label={details}
          data-tone={tone} data-level={strength} data-size={size(wide[i])} data-phone={size(tall[i])}
          className={mapStyles.box + " " + styles.tile} style={place(wide[i],tall[i],1344,580,358,1100)}>
          <span>{row.label}</span><b>{change === "Not reported" ? "—" : change}</b>
        </div>;
      })}
    </div>
    <p className="d-note"><span className={styles.up}>●</span> Up &nbsp; <span className={styles.down}>●</span> Down &nbsp; ● Flat or unavailable</p>
    <details><summary>Read the moves by holding</summary><ul>{slots.map(({row,id})=><li key={id}>{row.label}, {row.account}: {row.appChangeBps === undefined ? "Not reported" : percent.format(row.appChangeBps / 10_000)}</li>)}</ul></details>
    </>}
  </section>;
}
