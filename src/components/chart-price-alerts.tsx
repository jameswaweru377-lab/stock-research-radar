"use client";
import {useEffect,useState,useSyncExternalStore} from "react";
import Link from "next/link";
import {evaluatePriceAlerts,parsePriceAlerts,readAlertSnapshot,saveAlerts,subscribeAlerts,type AlertDirection,type Observation} from "../lib/market/chart-price-alerts";
export function useChartPriceAlerts(symbol:string,observation:Observation|undefined,now:number|undefined,enabled:boolean){
 const samplePrice=observation?.price,sampleTime=observation?.asOf,sampleSource=observation?.source;
 const raw=useSyncExternalStore(subscribeAlerts,readAlertSnapshot,()=>"[]");
 useEffect(()=>{
  if(!enabled||samplePrice===undefined||!sampleTime||!sampleSource||now===undefined||document.visibilityState!=="visible")return;
  const rules=parsePriceAlerts(readAlertSnapshot()),next=evaluatePriceAlerts(rules,symbol,{price:samplePrice,asOf:sampleTime,source:sampleSource},now);
  if(next!==rules)saveAlerts(next);
 },[enabled,symbol,samplePrice,sampleTime,sampleSource,now]);
 return parsePriceAlerts(raw).filter(rule=>rule.symbol===symbol);
}
export function ChartAlertEditor({symbol,price,onClose}:{symbol:string;price:number;onClose:()=>void}){
 const [level,setLevel]=useState(String(Number(price.toPrecision(10)))),[direction,setDirection]=useState<AlertDirection>("either"),[message,setMessage]=useState("");
 return <form className="radar-chart-alert-editor" role="dialog" aria-label="Create price alert" onKeyDown={e=>{if(e.key==="Escape")onClose();}} onSubmit={e=>{e.preventDefault();const value=Number(level),rules=parsePriceAlerts(readAlertSnapshot());if(!Number.isFinite(value)||value<=0){setMessage("Enter a positive price.");return;}if(rules.length>=50){setMessage("Remove an existing alert first (50 alert limit).");return;}if(saveAlerts([{id:crypto.randomUUID(),symbol,level:value,direction,createdAt:new Date().toISOString()},...rules]))onClose();else setMessage("Browser storage unavailable.");}}>
 <header><strong>{symbol} price alert</strong><button type="button" aria-label="Close alert editor" onClick={onClose}>×</button></header>
 <label>Price (USD)<input autoFocus type="number" min="0" step="any" required value={level} onChange={e=>setLevel(e.target.value)}/></label>
 <label>Condition<select value={direction} onChange={e=>setDirection(e.target.value as AlertDirection)}><option value="either">Crosses level</option><option value="above">Crosses above</option><option value="below">Crosses below</option></select></label>
 <p className="muted">Checks fresh executed trades from the open chart feed in this browser tab. Not a background or push alert. Gaps can miss a crossing.</p>
 <button className="control" type="submit">Create alert</button><Link href="/notifications">Manage alerts</Link>{message&&<p role="status">{message}</p>}
 </form>;
}
export function ChartPriceAlertList({embedded=false}:{embedded?:boolean}={}){
 const rules=parsePriceAlerts(useSyncExternalStore(subscribeAlerts,readAlertSnapshot,()=>"[]"));
 const [message,setMessage]=useState("");
 return <section className={embedded?"radar-alert-list":"panel radar-alert-list"}>{!embedded&&<h2>Chart price alerts</h2>}<p className="muted">Alerts you set on a chart. They fire once when the price crosses your level while that chart is open on this device.</p>{rules.length?rules.map(rule=><div key={rule.id}><Link href={rule.symbol.includes("/")?"/crypto/"+rule.symbol.replace("/","-"):"/stocks/"+rule.symbol}>{rule.symbol}</Link><span>{rule.direction==="either"?"Crosses level":rule.direction==="above"?"Crosses above":"Crosses below"} {rule.level.toLocaleString("en-US",{maximumFractionDigits:12})} USD</span><span>{rule.triggered?"Triggered at "+rule.triggered.price+" · "+rule.triggered.source+" · "+rule.triggered.asOf:"Waiting for crossing"}</span><button className="control" onClick={()=>{if(!saveAlerts(parsePriceAlerts(readAlertSnapshot()).filter(r=>r.id!==rule.id)))setMessage("Could not remove alert.");}}>Remove</button></div>):<p className="muted">No price alerts yet. On any chart, click the ＋ next to the crosshair price to set one.</p>}{message&&<p role="status">{message}</p>}</section>;
}
