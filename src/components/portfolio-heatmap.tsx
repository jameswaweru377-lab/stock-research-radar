"use client";
import {useState} from "react";
import {portfolioMarketDay} from "@/lib/portfolio-delayed";
import {holdingMarketMove,MarketMoveAttribution} from "./portfolio-market-move";
import type {PortfolioDelayedReading} from "./portfolio-delayed-prices";
import {place,size} from "./market-map";
import mapStyles from "./market-map.module.css";
import styles from "./portfolio-heatmap.module.css";
import {treemap} from "@/lib/market/market-map";
import {businessKinds,type BusinessKind} from "@/lib/business-color";
import {sectorBody} from "@/lib/market/market-map-reading";
import {heatTone} from "@/lib/market/heat-tone";
import {groupPortfolioHeatmap,portfolioHeatmapWeights} from "@/lib/portfolio-visuals";
import {estimateMarketGain} from "@/lib/portfolio-holdings-market";
import type {Snapshot} from "@/lib/personal-holdings";

const percent = new Intl.NumberFormat("en-US",{style:"percent", signDisplay:"exceptZero", maximumFractionDigits:2});
const formatChange = (bps:number|undefined) => bps === undefined ? "Unavailable" : percent.format(bps / 10_000);
const shortGroup:Record<BusinessKind,string>={tech:"TECH",media:"MEDIA",shop:"SHOP",health:"HEALTH",money:"FIN",energy:"ENERGY",make:"IND",coin:"CRYPTO",rest:"OTHER"};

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
  const {groups,scale}=groupPortfolioHeatmap(slots,delayed.businessGroups);
  const W=1344,H=Math.max(580,slots.length*24),w=358,h=Math.max(760,slots.length*65);
  const weights=groups.map(group=>group.weight);
  const wide=treemap(weights,{x:0,y:0,w:W,h:H}),tall=treemap(weights,{x:0,y:0,w,h});
  const groupChange=(bps:number|undefined)=>bps===undefined?"—":formatChange(bps);
  const summary=(group:typeof groups[number])=>businessKinds[group.kind]+" · "+groupChange(group.bps)+" equal-weight average of comparable displayed holdings · "+group.priced+"/"+group.slots.length+" holding tiles";
  return <section className={"d-block " + styles.panel}>
    <div className={styles.head}>
      <div className={styles.heading}>
        <h2 className="d-h2">Holdings heatmap</h2>
        <details className={styles.info}>
          <summary aria-label="About heatmap prices and changes">i</summary>
          <div className={styles.infoBody}>
            <p>Since purchase compares qualifying delayed quotes with estimated bought values. Positions without both are excluded from the calculation.</p>
            <p>Market day shows delayed regular-session moves. If a fresh move is missing, a tile can show a time-stamped last quote or a dated, split-adjusted previous close. When days differ, a previous-close tile stays neutral and does not size itself by that older move. Intraday Alpaca SIP quotes are delayed by 15 minutes, checked up to once a minute while this tab is visible, and are not adjusted for corporate actions.</p>
            <p>Holdings are grouped by business using the same categories as Markets and Watchlist. Bigger tiles show bigger absolute moves, scaled for readability, not position value. Group percentages are equal-weight averages of comparable displayed holdings, not sector or portfolio returns. Counts show coverage. A dash means unavailable; an older-session fallback remains neutral and is excluded from the group average.</p>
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
      "Estimated using delayed market quotes and implied buy values."} Bigger tiles show bigger moves, scaled for readability.</p>
    {!slots.length ? <p className="d-note">No holdings to show.</p> : <>
      {!any && <p className="d-note">{market ? "No current daily moves are available." : "No quoted position has an estimated buy value."}</p>}
      <div className={mapStyles.map + " " + styles.map} style={{"--holding-h":H+"px","--holding-ph":h+"px"} as React.CSSProperties} role="group" aria-label={market ? "Market day holding moves grouped by business" : "Holding changes since purchase grouped by business"}>
        {groups.map((group,g)=>{
          const desktop=sectorBody(wide[g]),phone=sectorBody(tall[g]);
          const inner=treemap(group.slots.map(slot=>slot.weight),desktop),small=treemap(group.slots.map(slot=>slot.weight),phone);
          const direction=group.bps===undefined?0:Math.sign(group.bps);
          return <section key={group.kind} className={mapStyles.sector} data-sector={group.kind} aria-label={summary(group)} style={place(wide[g],tall[g],W,H,w,h)}>
            <header className={mapStyles.sectorHeader} title={summary(group)}>
              <span className={mapStyles.sectorName}>{businessKinds[group.kind]}</span>
              <span className={mapStyles.sectorShort} aria-hidden="true">{shortGroup[group.kind]}</span>
              <span className={mapStyles.sectorStat} data-dir={direction}>{groupChange(group.bps)} <small>{group.priced}/{group.slots.length}</small></span>
            </header>
            <div className={mapStyles.sectorBody} role="list" aria-label={businessKinds[group.kind]+" holdings"}>
              {group.slots.map(({id,row,tone},i)=>{
                const move=marketMoveFor(row.label);
                const bps=move?.bps??row.appChangeBps;
                const change=formatChange(bps);
                const details=row.label+", "+row.account+": "+change+(move?.provenance?" · "+move.provenance.text:"");
                const color=heatTone(row.appChangeBps===undefined?null:row.appChangeBps/100,scale);
                return <div key={id} role="listitem" title={details} aria-label={details}
                  data-tone={tone} data-size={size(inner[i])} data-phone={size(small[i])}
                  className={mapStyles.box+" "+styles.tile} style={{...place(inner[i],small[i],desktop.w,desktop.h,phone.w,phone.h),"--k":color.k,"--k-ink":color.ink,"--k-sub":color.sub} as React.CSSProperties}>
                  <span>{row.label}</span><b>{bps===undefined?"—":change}</b>
                  <MarketMoveAttribution provenance={move?.provenance} className={styles.tileBasis}/>
                </div>;
              })}
            </div>
          </section>;
        })}
      </div>
      <ul className={mapStyles.sectors} aria-label="Business groups and holdings coverage">{groups.map(group=><li key={group.kind} title={summary(group)}>{businessKinds[group.kind]} <b data-dir={group.bps===undefined?0:Math.sign(group.bps)}>{groupChange(group.bps)}</b> <small>{group.priced}/{group.slots.length}</small></li>)}</ul>
      <p className="d-note"><span className={styles.up}>●</span> Up &nbsp; <span className={styles.down}>●</span> Down &nbsp; ● Grey: flat, unavailable or older session &nbsp; — Unavailable</p>
      <details><summary>Read the moves by holding</summary><ul>{slots.map(({row,id})=>{
        const move=marketMoveFor(row.label);
        return <li key={id}>{row.label}, {row.account}: {formatChange(move?.bps??row.appChangeBps)}
          <MarketMoveAttribution provenance={move?.provenance} className={styles.listBasis}/>
        </li>;
      })}</ul></details>
    </>}
  </section>;
}
