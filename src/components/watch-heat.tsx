"use client";
import Link from "next/link";
import { useId, useState } from "react";
import { businessKind, businessKinds, type BusinessKind } from "../lib/business-color";
import { sectorBody } from "../lib/market/market-map-reading";
import { shortCompanyName } from "../lib/market/company-name";
import { treemap, type Box } from "../lib/market/market-map";
import { AreaLine } from "./area-line";
import { place, size } from "./market-map";
import map from "./market-map.module.css";
import styles from "./watch-heat.module.css";

import { heatScale, heatTone } from "../lib/market/heat-tone";
export { heatScale, heatTone } from "../lib/market/heat-tone";

const pct = (n: number | null | undefined) => n == null || !Number.isFinite(n) ? "—" : (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(2) + "%";
export type HeatStock = { symbol: string; name?: string; group?: string; quote?: { changePercent: number | null; feed?: string | null; status?: string; session?: string; asOf?: string; completedDate?: string; changeBasis?: string }; closes?: number[]; reason: string | null; label?: string | null; news?: { headline: string; at: string | null } };
/** Stretch a line of length total so the part [a, b] grows by k and the rest shrinks to fit; boundaries between blocks stay in order. */
const stretch = (v: number, a: number, b: number, total: number, k: number) => { const grow = Math.max(1, Math.min(k, 0.85 * total / (b - a || 1))), o = total - (b - a) < 1 ? 1 : (total - grow * (b - a)) / (total - (b - a)); return v <= a ? v * o : v <= b ? a * o + (v - a) * grow : a * o + (b - a) * grow + (v - b) * o; };
export const warp = (box: Box, hot: Box, W: number, H: number, kx: number, ky: number): Box => { const x = stretch(box.x, hot.x, hot.x + hot.w, W, kx), y = stretch(box.y, hot.y, hot.y + hot.h, H, ky); return { x, y, w: stretch(box.x + box.w, hot.x, hot.x + hot.w, W, kx) - x, h: stretch(box.y + box.h, hot.y, hot.y + hot.h, H, ky) - y }; };
const ago = (at: string | null, now: number) => { const m = at ? Math.round((now - Date.parse(at)) / 60_000) : NaN; return !Number.isFinite(m) || m < 0 ? "" : m < 60 ? Math.max(m, 1) + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " d ago"; };
/** Saved stocks as a heat map: block colour shows the day's move, with each stock's price line. Stocks that need a look get double the area. */
export function WatchHeat({ stocks, height = 460, phoneHeight = 760, width = 1344, phoneWidth = 358, bySize = false, share, ariaLabel = "Your saved stocks", scale, groupedScale }: { stocks: HeatStock[]; height?: number; phoneHeight?: number; width?: number; phoneWidth?: number; bySize?: boolean; share?: number; ariaLabel?: string; scale?: number; groupedScale?: number }) {
  const shade = scale ?? heatScale(stocks.map(stock => stock.quote?.changePercent));
  // shortcut: no market values for saved stocks, so area is 2 for stocks needing a look and 1 for the rest; use real company value if it is ever saved.
  // bySize: area follows the size of the day's move (floor 0.8 so a tiny move stays readable); otherwise 2 for stocks needing a look, 1 for the rest.
  const weight = (stock: HeatStock) => groupedScale !== undefined ? watchTileWeight(stock.quote?.changePercent, groupedScale) : bySize ? Math.max(0.8, Math.abs(stock.quote?.changePercent ?? 0)) : stock.reason ? 2 : 1;
  // A block with news stretches in place on hover or focus: the grid is stretched around it (more sideways than up and down), so every block keeps its place and order and the others are squeezed.
  const [hot, setHot] = useState<string | null>(null), [now] = useState(() => Date.now());
  const sorted = [...stocks].sort((a, b) => weight(b) - weight(a)), weights = sorted.map(weight), W = width, H = height, w = phoneWidth, h = phoneHeight;
  const wide = treemap(weights, { x: 0, y: 0, w: W, h: H }), tall = treemap(weights, { x: 0, y: 0, w, h });
  const at = sorted.findIndex(stock => stock.symbol === hot);
  const wideNow = at < 0 ? wide : wide.map(box => warp(box, wide[at], W, H, 1.7, 1.3)), tallNow = at < 0 ? tall : tall.map(box => warp(box, tall[at], w, h, 1.7, 1.3));
  return <div className={`${map.map} ${styles.wrap}`} style={(share === undefined ? { "--wh": height + "px", "--wph": phoneHeight + "px" } : { "--wh": `calc(max(520px, 75svh) * ${share})`, "--wph": `calc(max(560px, 75svh) * ${share})` }) as React.CSSProperties} role="list" aria-label={ariaLabel} onMouseLeave={() => setHot(null)}>{sorted.map((stock, i) => {
    const { symbol, name, quote, closes, news } = stock, delayed = quote?.feed === "delayed_sip" && quote.status === "current" && quote.session === "regular";
    const label = stock.label ?? (delayed ? "15 min delayed" : null), big = size(wideNow[i]) !== "s", tone = heatTone(quote?.changePercent, shade);
    const hasMove = quote?.changePercent != null && Number.isFinite(quote.changePercent);
    const source = quote?.changeBasis === "completed-regular" ? (quote.feed === "iex" ? "Completed IEX session" : "Completed regular session") : quote?.feed === "iex" ? "Alpaca IEX" : delayed ? "Alpaca SIP" : "";
    const timestamp = quote?.completedDate ?? quote?.asOf;
    const evidence = groupedScale === undefined ? "" : hasMove ? (source ? ", " + source : "") + (timestamp ? ", " + timestamp : "") : ", Price change unavailable";
    return <Link key={symbol} role="listitem" prefetch={false} href={"/stocks/" + encodeURIComponent(symbol)} title={`${name ? shortCompanyName(name) : symbol}, ${pct(quote?.changePercent)}${delayed ? ", price delayed about 15 minutes" : ""}${evidence}`}
      data-kind="move" data-size={size(wideNow[i])} data-phone={size(tallNow[i])} className={`${map.box} ${styles.slide} ${symbol === hot ? styles.on : ""}`} onMouseEnter={news ? () => setHot(symbol) : undefined} onFocus={news ? () => setHot(symbol) : undefined} onBlur={news ? () => setHot(null) : undefined} style={{ ...place(wideNow[i], tallNow[i], W, H, w, h), "--k": tone.k, "--k-ink": tone.ink, "--k-sub": tone.sub } as React.CSSProperties}>
      <span>{big && name ? shortCompanyName(name) : symbol}</span><span className={styles.mid}><b className={styles.move} data-dir={Math.sign(quote?.changePercent ?? 0)}>{pct(quote?.changePercent)}</b>{label && <span className={styles.label}>{label}</span>}</span>
      {news && <div className={styles.news}><span className={styles.top}><i/>Latest news</span><p>{news.headline}</p><span className={styles.foot}><span>{ago(news.at, now)}</span><span>Open stock ↗</span></span></div>}
      {closes && closes.length > 1 && <span className={styles.line}><AreaLine values={closes} height={64} label={`${symbol} closing prices`}/></span>}
    </Link>;
  })}</div>;
}


const shortGroup: Record<BusinessKind,string> = {tech:"TECH",media:"MEDIA",shop:"SHOP",health:"HEALTH",money:"FIN",energy:"ENERGY",make:"IND",coin:"CRYPTO",rest:"OTHER"};

/** Use the same business classification as Markets, not invented company valuations.
 * A bounded square-root area scale leaves room for even flat/unpriced tickers. */
function watchTileWeight(change: number | null | undefined, scale: number) {
  return 1 + 3 * Math.sqrt(Math.min(1, change != null && Number.isFinite(change) ? Math.abs(change) / Math.max(3,scale) : 0));
}
export function groupWatchHeat(stocks: readonly HeatStock[]) {
  const unique = [...new Map(stocks.map(stock => [stock.symbol,stock])).values()];
  const scale = heatScale(unique.map(stock=>stock.quote?.changePercent));
  const groups = new Map<BusinessKind,HeatStock[]>();
  for (const stock of unique) {
    const kind = businessKind(stock.symbol,stock.group);
    groups.set(kind,[...(groups.get(kind)??[]),stock]);
  }
  return [...groups].map(([kind,stocks])=>{
    const priced=stocks.flatMap(stock=>stock.quote?.changePercent!=null&&Number.isFinite(stock.quote.changePercent)?[stock.quote.changePercent]:[]);
    return {kind,stocks,priced:priced.length,change:priced.length?priced.reduce((sum,move)=>sum+move,0)/priced.length:null,
      weight:stocks.reduce((sum,stock)=>sum+watchTileWeight(stock.quote?.changePercent,scale),0),scale};
  }).sort((a,b)=>b.weight-a.weight||a.kind.localeCompare(b.kind));
}

type HeatScope="all"|"leaders"|"strong"|"volatile";
function WatchHeatInfo({scope}:{scope:HeatScope}){
  const id=useId();
  const [hovered,setHovered]=useState(false),[focused,setFocused]=useState(false),[pinned,setPinned]=useState(false);
  const open=hovered||focused||pinned;
  const dismiss=()=>{setHovered(false);setFocused(false);setPinned(false);};
  return <span className={map.info} onPointerEnter={event=>{if(event.pointerType==="mouse")setHovered(true);}} onPointerLeave={()=>setHovered(false)}>
    <button type="button" className={map.infoButton} aria-label={scope==="strong"?"About the strong-company heatmap":scope==="volatile"?"About the volatile watchlist heatmap":"About the watchlist heatmap"} aria-expanded={open} aria-controls={id} aria-describedby={id}
      onFocus={event=>setFocused(event.currentTarget.matches(":focus-visible"))} onBlur={()=>{setFocused(false);setPinned(false);}} onClick={()=>setPinned(value=>!value)} onKeyDown={event=>{if(event.key==="Escape")dismiss();}}>i</button>
    <span id={id} role="tooltip" className={map.infoPanel} hidden={!open}>{scope==="strong"?"Up to five biggest gains and five biggest losses from the qualifying strong-company list, grouped by business.":scope==="volatile"?"Only stocks you manually marked Volatile, grouped by business. This label is your selection, not a measured volatility score.":scope==="leaders"?"Up to six biggest gains and six biggest losses from your saved stocks, grouped by business.":"Only stocks in your normal watchlist, grouped by business."} Bigger tiles mean larger absolute moves (scaled for readability), not market value. Green = gain, red = loss, grey = flat or unavailable (—). Group percentages are equal-weight averages of displayed priced {scope==="strong"?"strong companies":scope==="volatile"?"volatile saved stocks":"saved stocks"} only, not sector index returns. Counts show coverage. Hover or focus a tile for its price evidence. Pick one to open its stock page.</span>
  </span>;
}

/** One nested treemap for the watchlist, using existing approved session moves only. */
export function GroupedWatchHeat({stocks,scope="all"}: {stocks:HeatStock[];scope?:HeatScope}) {
  const groups=groupWatchHeat(stocks);
  const strong=scope==="strong", volatile=scope==="volatile", entity=strong?"strong companies":volatile?"volatile saved stocks":"saved stocks";
  if(!groups.length)return volatile?<section className="d-col" aria-label="Volatile watchlist performance heatmap"><div className={map.heading}><h2 className="d-h2">Volatile watchlist</h2><WatchHeatInfo scope={scope}/></div><p className="d-note">No volatile stocks yet. Choose Volatile when adding a stock.</p></section>:<p className="d-note">{strong?"No strong companies to display.":"No normal stocks to display."}</p>;
  const count=groups.reduce((sum,group)=>sum+group.stocks.length,0);
  const weights=groups.map(group=>group.weight),W=1344,H=Math.max(520, count*18),w=358,h=Math.max(520,count*65);
  const wide=treemap(weights,{x:0,y:0,w:W,h:H}),tall=treemap(weights,{x:0,y:0,w,h});
  const summary=(group:typeof groups[number])=>`${businessKinds[group.kind]} · ${pct(group.change)} equal-weight average of displayed ${entity} with usable moves · ${group.priced}/${group.stocks.length} prices`;
  return <section className="d-col" aria-label={strong?"Strong-company performance heatmap":volatile?"Volatile watchlist performance heatmap":"Watchlist performance heatmap"}>
    <div className={map.heading}><h2 className="d-h2">{strong?"Strong-company heatmap":volatile?"Volatile watchlist":scope==="all"?"Normal watchlist":"Watchlist heatmap"}</h2><WatchHeatInfo scope={scope}/></div>
    {scope==="leaders"&&<p className="d-note">Up to six biggest gains and six biggest losses · {count} displayed</p>}
    {strong&&<p className="d-note">Up to five biggest gains and five biggest losses · {count} displayed</p>}
    <div className={`${map.map} ${styles.groupedMap}`} style={{"--group-h":H+"px","--group-ph":h+"px"} as React.CSSProperties} role="group" aria-label={strong?"Strong companies grouped by business":volatile?"Volatile stocks grouped by business":"Saved stocks grouped by business"}>
      {groups.map((group,i)=>{
        const desktop=sectorBody(wide[i]),phone=sectorBody(tall[i]);
        return <section key={group.kind} className={map.sector} data-sector={group.kind} aria-label={summary(group)} style={place(wide[i],tall[i],W,H,w,h)}>
          <header className={map.sectorHeader} title={summary(group)}>
            <span className={map.sectorName}>{businessKinds[group.kind]}</span>
            <span className={map.sectorShort} aria-hidden="true">{shortGroup[group.kind]}</span>
            <span className={map.sectorStat} data-dir={group.change===null?0:Math.sign(group.change)}>{pct(group.change)} <small>{group.priced}/{group.stocks.length}</small></span>
          </header>
          <div className={`${map.sectorBody} ${styles.groupBody}`}>
            <WatchHeat stocks={group.stocks} groupedScale={group.scale} scale={group.scale} width={desktop.w} height={desktop.h} phoneWidth={phone.w} phoneHeight={phone.h} ariaLabel={businessKinds[group.kind]+" "+entity}/>
          </div>
        </section>;
      })}
    </div>
    <ul className={map.sectors} aria-label={strong?"Business groups and strong-company coverage":volatile?"Business groups and volatile watchlist coverage":"Business groups and watchlist coverage"}>{groups.map(group=><li key={group.kind} title={summary(group)}>{businessKinds[group.kind]} <b data-dir={group.change===null?0:Math.sign(group.change)}>{pct(group.change)}</b> <small>{group.priced}/{group.stocks.length}</small></li>)}</ul>
  </section>;
}
