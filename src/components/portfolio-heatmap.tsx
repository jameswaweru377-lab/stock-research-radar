import {place,size} from "./market-map";
import mapStyles from "./market-map.module.css";
import styles from "./portfolio-heatmap.module.css";
import {treemap} from "@/lib/market/market-map";
import {portfolioHeatmapWeights} from "@/lib/portfolio-visuals";
import type {Snapshot} from "@/lib/personal-holdings";

const percent = new Intl.NumberFormat("en-US",{style:"percent", signDisplay:"exceptZero", maximumFractionDigits:2});
export function PortfolioHeatmap({snapshot}: {snapshot:Snapshot}) {
  const slots = portfolioHeatmapWeights(snapshot.rows);
  if (!slots.some(s=>s.row.appChangeBps !== undefined)) return <section className={"d-block " + styles.panel}><h2 className="d-h2">Holdings heatmap</h2><p className="d-note">Add an app-reported change to see the heatmap.</p></section>;
  const weights = slots.map(s=>s.weight);
  const wide = treemap(weights,{x:0,y:0,w:1344,h:580});
  const tall = treemap(weights,{x:0,y:0,w:358,h:1100});
  return <section className={"d-block " + styles.panel}>
    <div className={styles.head}><h2 className="d-h2">Holdings heatmap</h2><time dateTime={snapshot.day}>{snapshot.day}</time></div>
    <p className="d-note">Both accounts, one map. Bigger tiles mean a larger percentage move, up or down. These are app-reported changes, not today’s moves or position sizes.</p>
    <div className={mapStyles.map + " " + styles.map} role="list" aria-label="App-reported holding changes">
      {slots.map(({row,tone},i)=>{
        const change = row.appChangeBps === undefined ? "Not reported" : percent.format(row.appChangeBps / 10_000);
        const details = row.label + ", " + row.account + ": " + change;
        const strength = Math.min(3,Math.floor(Math.abs(row.appChangeBps ?? 0)/1000));
        return <div key={row.account+"|"+row.label} role="listitem" title={details} aria-label={details}
          data-tone={tone} data-level={strength} data-size={size(wide[i])} data-phone={size(tall[i])}
          className={mapStyles.box + " " + styles.tile} style={place(wide[i],tall[i],1344,580,358,1100)}>
          <span>{row.label}</span><b>{change === "Not reported" ? "—" : change}</b>
        </div>;
      })}
    </div>
    <p className="d-note"><span className={styles.up}>●</span> Up &nbsp; <span className={styles.down}>●</span> Down &nbsp; ● Flat or unavailable</p>
    <details><summary>Read the moves by holding</summary><ul>{slots.map(({row})=><li key={row.account+"|"+row.label}>{row.label}, {row.account}: {row.appChangeBps === undefined ? "Not reported" : percent.format(row.appChangeBps / 10_000)}</li>)}</ul></details>
  </section>;
}
