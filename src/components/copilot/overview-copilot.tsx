"use client";
import {useState,type ReactNode} from "react";
import {ChartCommandIcon} from "../chart-command-icon";
import type {useCopilotReading} from "./trade-check";
import {hypotheticalExit,moment,type CopilotReading} from "../../lib/copilot/trade";
import {eatTime,scheduleChecked,scheduleThrough} from "../../lib/copilot/events";
import {riskEvidence,type RiskFlags} from "../../lib/market/confirmed-risk";
import {historicalRisk} from "../../lib/copilot/history";
import {indicatorReadings} from "../../lib/copilot/indicator-readout";
import styles from "./overview-copilot.module.css";

export type CopilotState=ReturnType<typeof useCopilotReading>;
const dollars=(n:number|null|undefined)=>n==null?"Unavailable":"$"+n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:Math.abs(n)>0&&Math.abs(n)<.01?4:2});
const measured=(n:number|null,suffix="")=>n===null?<span className={styles.muted}>Not measured yet</span>:n.toFixed(3)+suffix;
// Built from parts so server (Node ICU) and browser print the same text ("Wed 9 Dec, 22:00"); avoids hydration mismatch.
const date=(at:string)=>{const p=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(new Date(at)).map(x=>[x.type,x.value]));return p.weekday+" "+p.day+" "+p.month+", "+p.hour+":"+p.minute;};
// Seconds included so each automatic refresh is visible.
const clock=(at:string)=>new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",dateStyle:"medium",timeStyle:"medium"}).format(new Date(at))+" EAT";
const time=(at:string)=>new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",timeStyle:"medium"}).format(new Date(at))+" EAT";
function Info({children}:{children:ReactNode}){return <span className={styles.info} tabIndex={0} aria-label="More information"><ChartCommandIcon name="info"/><span role="tooltip">{children}</span></span>;}
function Pill({tone="neutral",children}:{tone?:string;children:ReactNode}){return <span className={styles.pill} data-tone={tone}>{children}</span>;}
function RiskPill({value}:{value:boolean|null}){return <Pill tone={value===true?"red":value===false?"green":"neutral"}>{value===true?"Active":value===false?"Not seen":"Unavailable"}</Pill>;}
function Card({title,icon,note,children}:{title:string;icon:string;note:ReactNode;children:ReactNode}){return <div className={styles.card}><div className={styles.cardHeading}><ChartCommandIcon name={icon}/><h3>{title}</h3><Info>{note}</Info></div>{children}</div>;}
function Fold({title,note,children,initial=false}:{title:string;note:ReactNode;children:ReactNode;initial?:boolean}){return <details className={styles.fold} open={initial||undefined}><summary><h3>{title}</h3><Info>{note}</Info><span aria-hidden="true" className={styles.chevron}>⌄</span></summary><div className={styles.foldBody}>{children}</div></details>;}
const countdown=(at:string,asOf:string)=>{const mins=Math.ceil((Date.parse(at)-Date.parse(asOf))/60000);if(mins<=0)return "Recently released";if(mins<60)return "in "+mins+" min";if(mins<1440)return "in "+Math.floor(mins/60)+" hr";const days=Math.floor(mins/1440);return "in "+days+(days===1?" day":" days");};
const eventName=(s:string)=>s.replace("Fed interest rate decision","Fed decision");
const plainRisk:Record<keyof RiskFlags,string>={
 C:"First 5 minutes after the 9:30 ET open (17:30 EAT). Dips are about 2.5× deeper than usual, with no usual direction.",
 F:"Price fell more than 2% in the last 10 minutes. The next 15 minutes usually dip about 5–6× deeper than normal, with no usual direction.",
};
const riskNoteFor=(r:CopilotReading)=>"Closed IEX one-minute bars; regular session only. Coverage: "+(r.coverage==null?"unavailable":r.coverage.toFixed(0)+"%")+". No observed warning does not mean risk-free.";
const eventNote="Official BLS/Fed calendar checked "+scheduleChecked+", through "+scheduleThrough+". EAT. Dates may change; earnings coverage is incomplete and unscheduled news can occur. Countdown as of last refresh.";
export function TradeHeader({symbol,state}:{symbol:string;state:CopilotState}){
 const {reading,pending,error,refresh}=state;
 return <div className={styles.root}><header className={styles.header}><h2>Check this trade · {symbol}</h2><div className={styles.headerActions}>{reading&&<small>Updated {clock(reading.asOf)}</small>}<button type="button" onClick={refresh} disabled={pending} aria-label={reading?"Refresh co-pilot":pending?"Loading co-pilot":"Retry co-pilot"} title={reading?"Refresh co-pilot":pending?"Loading co-pilot":"Retry co-pilot"}><ChartCommandIcon name="replay"/>{!reading&&(pending?"Loading…":"Retry")}</button></div></header>{error&&<p role="status">{error}</p>}</div>;
}
export function KeyNumbers({reading}:{reading:CopilotReading}){
 const status=moment(reading.flags,reading.session,reading.eventWarning),tone=status.tone==="🔴"?"red":status.tone==="🟡"?"amber":"green";
 const spread=reading.spread,next=reading.events[0];
 const spreadLabel=spread?(spread.percent<=.05?"Very cheap":spread.percent<=.25?"OK":"Expensive"):"Unavailable";
 return <div className={styles.root}><div className={styles.summaries}>
 <Card title="Is now a bad moment?" icon="risk" note={riskNoteFor(reading)}><div className={styles.big}><Pill tone={tone}>{status.tone} {tone==="red"?"Careful":tone==="amber"?"Unclear":"Calm"}</Pill></div><p>{status.reason}</p></Card>
 <Card title="Cheap to trade?" icon="measure" note={(spread?spread.source+" · "+spread.status+" · "+eatTime(spread.asOf)+". IEX is one exchange, so your broker's spread may differ.":"No usable quote.")+" Spread-only display bands: ≤0.05% very cheap, ≤0.25% OK, above 0.25% expensive. Not tested risk thresholds; fees and slippage excluded."}><div className={styles.big}>{dollars(spread?.dollars)}{spread&&<small> spread</small>}</div><div className={styles.inline}><Pill tone={spreadLabel==="Very cheap"?"green":spreadLabel==="Expensive"?"red":spreadLabel==="OK"?"amber":"neutral"}>{spreadLabel}</Pill>{spread&&<span className={styles.muted}>{spread.percent.toFixed(3)}% · IEX only</span>}</div></Card>
 <Card title="Typical move" icon="trend" note={"1-minute ATR(14): "+dollars(reading.minuteAtr)+". "+(reading.minuteSource??"Minute data unavailable")+(reading.minuteAsOf?" · "+eatTime(reading.minuteAsOf):"")+". "+(reading.dailySource??"Daily data unavailable")+(reading.dailyAsOf?" · "+reading.dailyAsOf.slice(0,10):"")+". Hourly range is the observed high-to-low span of complete hours; daily value is ATR(14). Neither is a forecast."}><div className={styles.big}>{reading.hourRange==null?"Unavailable":"≈ "+dollars(reading.hourRange)}{reading.hourRange!=null&&<small> per hour</small>}</div><p>{reading.dailyAtr==null?"Daily move unavailable":"≈ "+dollars(reading.dailyAtr)+" per day"}</p>{reading.hourRange!=null&&reading.minuteAsOf&&<p>Minute data to {time(reading.minuteAsOf)}</p>}</Card>
 <Card title="Next big event" icon="calendar" note={eventNote}><div className={styles.big}>{next?eventName(next.title):"No listed event"}</div>{next&&<><p>{date(next.at)} EAT</p><Pill>{countdown(next.at,reading.asOf)}</Pill></>}</Card>
 </div></div>;
}
export function SafetyExit({reading}:{reading:CopilotReading}){
 const [shares,setShares]=useState("1"),[price,setPrice]=useState("");
 const lastPrice=reading.minuteBars.at(-1)?.close??null;
 const live=reading.live,shownPrice=live?.price??lastPrice,entry=price.trim()?Number(price):shownPrice??NaN;
 const example=hypotheticalExit(Number(shares),entry,reading.hourRange);
 return <div className={styles.root}><Card title="Safety-exit calculator" icon="measure" note="If you bought at this price, a stop about 1.5 typical hourly moves below would sit here. Not an order or maximum loss; gaps, fees and slippage can make losses larger."><div className={styles.inputs}><label>Shares<input inputMode="decimal" value={shares} onChange={e=>setShares(e.target.value)}/></label><label>Entry price ($)<input inputMode="decimal" value={price} placeholder={shownPrice?shownPrice.toFixed(2)+(live?" (live IEX)":" (delayed)"):""} onChange={e=>setPrice(e.target.value)}/></label></div><div className={styles.result}><div><span>Example exit</span><strong>{dollars(example?.exit)}</strong></div><div><span>Loss at that exit</span><strong>{dollars(example?.loss)}</strong></div></div><div className={styles.line}><span>Earnings date</span>{reading.earnings?<a href={reading.earnings.url}>{date(reading.earnings.at)} EAT · official issuer</a>:<span title={"Curated issuer calendar · "+reading.asOf}>Not covered</span>}</div></Card></div>;
}
export function RiskChecks({reading}:{reading:CopilotReading}){
 return <div className={styles.root}><Card title="Risk checks" icon="risk" note={riskNoteFor(reading)}>{(Object.keys(riskEvidence) as (keyof RiskFlags)[]).map(k=><div className={styles.line} key={k}><span className={styles.inline}>{riskEvidence[k].label}<Info>{plainRisk[k]}</Info></span><RiskPill value={reading.flags[k]}/></div>)}<p className={styles.footer}>Educational, not advice. You decide.</p></Card></div>;
}
export function MoreDetail({reading}:{reading:CopilotReading}){
 return <div className={styles.root}><div className={styles.folds}>
 <Fold title="What usually happens next" note="History, not a prediction. 2022–2023 practice years; final check on 2024–2025 pending. regular-session US stock SIP research. Cases = flagged minutes across 189 stocks. % higher and 60 minutes not measured. No combined probabilities." ><p className={styles.muted}>History, not a prediction</p>{(Object.keys(historicalRisk) as (keyof RiskFlags)[]).map(k=>{const s=historicalRisk[k];return <details key={k} className={styles.study} open={reading.flags[k]===true||undefined}><summary>{s.label}<RiskPill value={reading.flags[k]}/></summary><p>{s.summary}</p><div className={styles.tableWrap}><table><thead><tr><th>After</th><th>% higher</th><th>Mean move</th><th>Worst drop</th><th>Cases</th><th>Measured difference</th></tr></thead><tbody>{s.horizons.map(h=><tr key={h.minutes}><td>{h.minutes} min</td><td>{measured(h.higherPercent,"%")}</td><td>{measured(h.meanMovePercent,"%")}</td><td>{measured(h.typicalWorstDropPercent,"%")}</td><td>{h.sampleSize===null?measured(null):h.sampleSize.toLocaleString("en-US")}</td><td>{h.adverseDifferencePoints===null?measured(null):"+"+h.adverseDifferencePoints.toFixed(2)+" pp deeper dip · return gap "+(h.meanDifferencePoints??0).toFixed(2)+" pp (not significant)"}</td></tr>)}</tbody></table></div></details>})}</Fold>
 <Fold title="Indicators" note={(reading.minuteSource??"Minute data unavailable")+(reading.minuteAsOf?" · "+eatTime(reading.minuteAsOf):"")+". Describes the past, not the future. Exact next-hour track records not measured yet. Market context: opening data and distance from frozen IEX risk observations; VWAP value from IEX daily snapshot. Previous session: "+(reading.previous?.date??"Unavailable")+" (SIP split-adjusted). Pre-market: partial delayed SIP through "+(reading.premarket?eatTime(reading.premarket.asOf):"unavailable")+"."}><div className={styles.tableWrap}><table><thead><tr><th>Indicator</th><th>Value</th><th>What it says</th></tr></thead><tbody>{indicatorReadings(reading.minuteBars).map(i=><tr key={i.term}><td>{i.term}</td><td>{i.value==null?"Unavailable":i.value.toFixed(i.term==="MACD histogram"?4:2)}</td><td>{i.words}</td></tr>)}</tbody></table></div><h3 className={styles.contextTitle}>Market context</h3>{[["Opening volume vs prior 14 sessions",reading.relativeVolume==null?"Unavailable":reading.relativeVolume.toFixed(1)+"× normal"],["Previous completed day high",dollars(reading.previous?.high)],["Previous completed day low",dollars(reading.previous?.low)],["Previous completed day close",dollars(reading.previous?.close)],["Observed pre-market high",dollars(reading.premarket?.high)],["Observed pre-market low",dollars(reading.premarket?.low)],["First 5 regular minutes high",dollars(reading.openingHigh)],["First 5 regular minutes low",dollars(reading.openingLow)],["IEX daily aggregate VWAP",dollars(reading.vwap)],["Price vs today’s average (closed-minute IEX)",reading.vwapDistance==null?"Unavailable":(reading.vwapDistance>=0?"+":"")+reading.vwapDistance.toFixed(2)+"%"]].map(([label,value])=><div className={styles.line} key={label}><span>{label}</span><strong>{value}</strong></div>)}</Fold>
 <Fold title="Upcoming events" note={eventNote}>{reading.eventWarning&&<p role="status"><Pill tone="red">{reading.eventWarning}</Pill></p>}{reading.events.length?reading.events.map(e=><div className={styles.line} key={e.at+e.title}><a href={e.url} target="_blank" rel="noreferrer">{eventName(e.title)}</a><Pill>{date(e.at)} EAT</Pill></div>):<p>No listed upcoming events.</p>}</Fold>
 </div></div>;
}
