"use client";
import {useState} from "react";
import {portfolioMarketDay} from "@/lib/portfolio-delayed";
import {holdingMarketMove,MarketMoveAttribution} from "./portfolio-market-move";
import type {PortfolioDelayedReading} from "./portfolio-delayed-prices";
import {place,size} from "./market-map";
import mapStyles from "./market-map.module.css";
import styles from "./portfolio-heatmap.module.css";
import {treemap} from "@/lib/market/market-map";
import {portfolioHeatmapWeights} from "@/lib/portfolio-visuals";
import {estimateMarketGain} from "@/lib/portfolio-holdings-market";
import type {Snapshot} from "@/lib/personal-holdings";

const percent = new Intl.NumberFormat("en-US",{style:"percent", signDisplay:"exceptZero", maximumFractionDigits:2});
const formatChange = (bps:number|undefined) => bps === undefined ? "Unavailable" : percent.format(bps / 10_000);

export function PortfolioHeatmap({snapshot,delayed}: {snapshot:Snapshot;delayed:PortfolioDelayedReading}) {
  const [mode,setMode]=useState<"market"|"since-purchase">("market");
  const market=mode==="market";
  const marketDay=portfolioMarketDay(delayed,{includeRetained:true});
  const marketMoveFor=(label:string)=>market?holdingMarketMove(marketDay,label):undefined;
  const slots=portfolioHeatmapWeights(snapshot.rows,market?marketDay?.changes??{}:undefined,
    market?undefined:parts=>{
      const gain=estimateMarketGain(parts,delayed.marks,delayed.now,delayed.completed);
      const bps=gain?Math.round(gain.rate*10_000):null;
      return bps!==null&&Number.isSafeInteger(bps)?bps:undefined;
    });
  const any=slots.some(s=>s.row.appChangeBps!==undefined||marketMoveFor(s.row.label)!==undefined);
  const weights = slots.map(s=>s.weight);
  const wide = treemap(weights,{x:0,y:0,w:1344,h:580});
  const tall = treemap(weights,{x:0,y:0,w:358,h:1100});
  return <section className={"d-block " + styles.panel}>
    <div className={styles.head}>
      <div className={styles.heading}>
        <h2 className="d-h2">Holdings heatmap</h2>
        <details className={styles.info}>
          <summary aria-label="About heatmap prices and changes">i</summary>
          <div className={styles.infoBody}>
            <p>Since purchase compares qualifying delayed quotes with estimated bought values. Positions without both are excluded from the calculation.</p>
            <p>Market day shows delayed regular-session moves. If a fresh move is missing, a tile can show a time-stamped last quote or a dated, split-adjusted previous close. When days differ, a previous-close tile stays neutral and does not size itself by that older move. Intraday Alpaca SIP quotes are delayed by 15 minutes, checked up to once a minute while this tab is visible, and are not adjusted for corporate actions.</p>
            <p>Bigger tiles show bigger moves. A dash means the change is unavailable.</p>
          </div>
        </details>
      </div>
      <div className={styles.modes} role="group" aria-label="Heatmap period">
        <button type="button" aria-pressed={!market} onClick={()=>setMode("since-purchase")}>Since purchase</button>
        <button type="button" aria-pressed={market} onClick={()=>setMode("market")}>Market day</button>
      </div>
    </div>
    <p className="d-note">{market ? marketDay ? <>
      {marketDay.kind==="live" ? "Regular session · 15 minutes behind the live prices on Watchlist and stock pages, so a small move can differ there" : "Last completed session · close to close"} · <time dateTime={marketDay.session}>{marketDay.session}</time> · {marketDay.source}.
    </> : "No verified market session changes yet." :
      "Estimated using delayed market quotes and implied buy values."} Bigger tiles show bigger moves.</p>
    {!slots.length ? <p className="d-note">No holdings to show.</p> : <>
      {!any && <p className="d-note">{market ? "No current daily moves are available." : "No quoted position has an estimated buy value."}</p>}
      <div className={mapStyles.map + " " + styles.map} role="list" aria-label={market ? "Market day holding moves" : "Holding changes since purchase"}>
        {slots.map(({id,row,tone},i)=>{
          const move=marketMoveFor(row.label);
          const bps=move?.bps??row.appChangeBps;
          const change = formatChange(bps);
          const details = row.label + ", " + row.account + ": " + change + (move?.provenance ? " · "+move.provenance.text : "");
          const strength = Math.min(3,Math.floor(Math.abs(row.appChangeBps ?? 0)/1000));
          return <div key={id} role="listitem" title={details} aria-label={details}
            data-tone={tone} data-level={strength} data-size={size(wide[i])} data-phone={size(tall[i])}
            className={mapStyles.box + " " + styles.tile} style={place(wide[i],tall[i],1344,580,358,1100)}>
            <span>{row.label}</span><b>{bps === undefined ? "—" : change}</b>
            <MarketMoveAttribution provenance={move?.provenance} className={styles.tileBasis}/>
          </div>;
        })}
      </div>
      <p className="d-note"><span className={styles.up}>●</span> Up &nbsp; <span className={styles.down}>●</span> Down &nbsp; ● 0% Flat &nbsp; — Unavailable</p>
      <details><summary>Read the moves by holding</summary><ul>{slots.map(({row,id})=>{
        const move=marketMoveFor(row.label);
        return <li key={id}>{row.label}, {row.account}: {formatChange(move?.bps??row.appChangeBps)}
          <MarketMoveAttribution provenance={move?.provenance} className={styles.listBasis}/>
        </li>;
      })}</ul></details>
    </>}
  </section>;
}
