"use client";

import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from "react";
import {useDismissMenu} from "./dismissible-details";
import Link from "next/link";
import { clearResearchAlerts, describeResearchAlert, markResearchAlertsRead, readResearchReadIds, removeResearchAlert, observeResearchSnapshot, readResearchAlerts, researchAlertsChangeEvent, researchAlertsStorageKey, resetResearchAlerts, setResearchAlertsEnabled, type Observation, type ResearchAlertsState } from "../lib/studio/research-alerts";
import styles from "./research-alerts.module.css";

const serverState:ResearchAlertsState={version:1,status:"ready",enabled:false,baseline:null,alerts:[]};
const serverSnapshot=JSON.stringify({...serverState,read:[]});
const utc=new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"});
const display=(stamp:string)=>utc.format(new Date(stamp))+" UTC";
function subscribe(listener:()=>void){
  function storage(event:StorageEvent){if(event.key===researchAlertsStorageKey||event.key===null)listener();}
  window.addEventListener("storage",storage);window.addEventListener(researchAlertsChangeEvent,listener);
  return ()=>{window.removeEventListener("storage",storage);window.removeEventListener(researchAlertsChangeEvent,listener);};
}
function getSnapshot(){return JSON.stringify({...readResearchAlerts(),read:readResearchReadIds()});}
export function useResearchUnreadCount(){
 const state:ResearchAlertsState & {read:string[]}=JSON.parse(useSyncExternalStore(subscribe,getSnapshot,()=>serverSnapshot));
 const read=new Set(state.read);
 return state.alerts.filter(alert=>!read.has(alert.id)).length;
}
function AlertMenu({title,unread,onRead,onDelete}:{title:string;unread:boolean;onRead:()=>void;onDelete:()=>void}){
  const [open,setOpen]=useState(false);
  useDismissMenu(open,()=>setOpen(false));
  return <span className={styles.menuWrap} data-menu>
    <button type="button" className={styles.kebab} aria-label={`Actions for ${title}`} aria-expanded={open} onClick={()=>setOpen(!open)}>⋮</button>
    {open&&<span className={styles.menu} role="menu">
      {unread&&<button type="button" role="menuitem" onClick={()=>{onRead();setOpen(false);}}>Mark as read</button>}
      <button type="button" role="menuitem" onClick={()=>{onDelete();setOpen(false);}}>Delete</button>
    </span>}
  </span>;
}

export function ResearchAlertsView({state,busy,message,confirmClear,onToggle,onCompare,onClear,onReset,onCancel,mode="both",read=[],onRead=()=>{},onDelete=()=>{}}:{read?:string[];onRead?:(ids:string[])=>void;onDelete?:(id:string)=>void;mode?:"both"|"history"|"settings";state:ResearchAlertsState;busy:boolean;message:string;confirmClear:boolean;onToggle:()=>void;onCompare:()=>void;onClear:()=>void;onReset:()=>void;onCancel:()=>void}){
  const available=state.status==="ready";
  const [page,setPage]=useState(0);
  const size=12, last=Math.max(0,Math.ceil(state.alerts.length/size)-1), current=Math.min(page,last);
  const listed=mode==="history"?state.alerts.slice(current*size,(current+1)*size):state.alerts;
  return <section id="research-change-alerts" data-mode={mode} className={`${styles.root} panel`} aria-labelledby="research-alerts-heading">
    <div className={styles.head}>
<h2 id="research-alerts-heading">Research-change alerts</h2>
      {mode!=="history"&&<span className="badge" data-status={state.enabled&&available?"ok":"unavailable"}>{!available?"Unavailable":state.enabled?"Enabled on this browser":"Off"}</span>}
    </div>
    {mode!=="history"&&<><div className={styles.actions}>
      <button className={state.enabled?"control":"action"} type="button" disabled={!available} aria-pressed={state.enabled} onClick={onToggle}>{state.enabled?"Disable research alerts":"Enable research alerts"}</button>
      <button className="control" type="button" disabled={!available||!state.enabled||busy} onClick={onCompare}>{busy?"Checking evidence…":"Check for changes"}</button>
      {confirmClear ? <><button className="control" type="button" onClick={onClear}>Confirm clear alert history</button><button className="control" type="button" onClick={onCancel}>Cancel</button></> : <button type="button" className="control" onClick={onClear} disabled={!available||state.alerts.length===0}>Clear alert history</button>}
      {state.status==="invalid"&&<button className="control" type="button" onClick={onReset}>Reset invalid local alert data</button>}
    </div>
    <p className={styles.info}>{!available?"Local alert data is unavailable or invalid. No evidence changes will be collected.":!state.enabled?"Alerts are off. Enabling saves a first comparison baseline on this browser; it does not create historical notifications.":state.baseline?<>Latest validated snapshot: <time dateTime={state.baseline.generatedAt}>{display(state.baseline.generatedAt)}</time>. Checks occur when you use the workspace, not while it is closed.</>:"Waiting for the first valid fresh snapshot. It will establish a baseline without generating alerts."}</p>
    {message&&<p role="status" className={styles.info}>{message}</p>}
    <details className={styles.info}><summary>How research alerts work</summary><p>Evidence changes are checked on this device. A change of market class or review status is listed once it has lasted 20 minutes. No background push is sent for this category.</p></details>
    </>}
    {mode==="history"&&state.alerts.length>0&&<div className={styles.actions}>
      <button className="control" type="button" disabled={state.alerts.every(a=>read.includes(a.id))} onClick={()=>onRead(state.alerts.map(a=>a.id))}>Mark all read</button>
      {confirmClear ? <><button className="control" type="button" onClick={onClear}>Yes, delete all</button><button className="control" type="button" onClick={onCancel}>Cancel</button></> : <button className="control" type="button" onClick={onClear}>Delete all</button>}
    </div>}
    {mode!=="settings"&&(state.alerts.length ? <ul className={styles.list} aria-label="Observed research change history">{listed.map(a=>{const notice=describeResearchAlert(a);return <li key={a.id} data-read={read.includes(a.id)||undefined}>
      <div className={styles.meta}><span className="badge" data-status={notice.attention?"stale":"ok"}>{notice.attention?"Review":"Information"}</span><span>{notice.source}</span>{!read.includes(a.id)&&<span className={styles.unread}>Unread</span>}{mode==="history"&&<AlertMenu title={notice.title} unread={!read.includes(a.id)} onRead={()=>onRead([a.id])} onDelete={()=>onDelete(a.id)}/>}</div>
      <h3>{notice.title}</h3><p>{notice.detail}</p>
      <div className={styles.meta}>Observed <time dateTime={a.observedAt}>{display(a.observedAt)}</time></div>
      {a.kind==="material"&&<div className={styles.meta}>Published <time dateTime={a.publishedAt}>{display(a.publishedAt)}</time></div>}
      <Link href={notice.href} className={styles.source}>Review source evidence ↗</Link>
    </li>;})}</ul> : <p className={styles.empty}>{state.enabled?"No research changes have been recorded on this device yet. This does not establish that nothing happened.":"No stored research-change alerts."}</p>)}
    {mode==="history"&&last>0&&<nav className={styles.actions} aria-label="Research history pages">
      {current>0&&<button className="control" type="button" onClick={()=>setPage(current-1)}>Newer</button>}
      <span>Page {current+1}</span>
      {current<last&&<button className="control" type="button" onClick={()=>setPage(current+1)}>Older</button>}
    </nav>}
    {mode==="both"&&<p className={styles.foot}>Only compact public research status and event identifiers stay in browser storage, up to 40 notices. The first check, stale snapshots, older or uncertain article mentions, and unavailable feeds cannot generate a material-event alert. Disabling stops new collection immediately; clearing removes the local history only.</p>}
  </section>;
}

const messages:Record<Observation["status"],(count:number)=>string>={
  off:()=>"Research alert collection is off.",unavailable:()=>"Alert storage or research evidence could not be checked. No alerts were added.",rejected:()=>"The snapshot was stale or failed validation. The baseline and prior alerts are unchanged.",unchanged:()=>"No newer validated snapshot was available. Sources may be cached.",baseline:()=>"A fresh baseline was saved. No alerts were inferred from initial or old data.",compared:(count)=>count===0?"No newly observed eligible changes in this comparison. Feed coverage is limited.":`${count} new evidence-change ${count===1?"notice":"notices"} saved on this device.`,
};
export function ResearchAlerts({mode="both",hideEmpty=false}:{mode?:"both"|"history"|"settings";hideEmpty?:boolean}={}){
  const {read,...state}:ResearchAlertsState&{read:string[]}=JSON.parse(useSyncExternalStore(subscribe,getSnapshot,()=>serverSnapshot));
  const [busy,setBusy]=useState(false);const [message,setMessage]=useState("");const [confirmClear,setConfirmClear]=useState(false);
  const active=useRef<AbortController|null>(null);
  const check=useCallback(async()=>{
    if(active.current||!readResearchAlerts().enabled||document.visibilityState!=="visible")return;
    const controller=new AbortController();active.current=controller;setBusy(true);setMessage("");
    const timeout=window.setTimeout(()=>controller.abort(),60_000);
    try{
      const response=await fetch("/api/studio",{cache:"no-store",signal:controller.signal});
      if(!response.ok)throw Error("Evidence unavailable");
      const raw=await response.text();if(raw.length>2_000_000)throw Error("Response too large");
      if(active.current!==controller||document.visibilityState!=="visible")return;
      const result=observeResearchSnapshot(JSON.parse(raw));
      setMessage(messages[result.status](result.added));
    }catch{if(active.current===controller)setMessage("Could not check current evidence. Existing alerts and the baseline are unchanged.");}
    finally{window.clearTimeout(timeout);if(active.current===controller){active.current=null;setBusy(false);}}
  },[]);
  useEffect(()=>{
    if(!state.enabled||state.status!=="ready")return;
    let requested=false;
    function onVisible(){if(!requested&&document.visibilityState==="visible"){requested=true;void check();}}
    onVisible();document.addEventListener("visibilitychange",onVisible);
    return ()=>{document.removeEventListener("visibilitychange",onVisible);active.current?.abort();active.current=null;};
  },[check,state.enabled,state.status]);
  function toggle(){
    const current=readResearchAlerts();const enabled=!current.enabled;
    if(setResearchAlertsEnabled(enabled)){
      if(!enabled){active.current?.abort();active.current=null;setBusy(false);}
      setMessage(enabled?"Research alerts enabled. A fresh baseline will be checked.":"Research alerts disabled. No new snapshots will be stored.");
    }else setMessage("The preference could not be saved. Alert collection has not changed.");
  }
  function clear(){
    if(!confirmClear){setConfirmClear(true);return;}
    setMessage(clearResearchAlerts()?"Stored research-change alert history cleared.":"Alert history could not be cleared.");setConfirmClear(false);
  }
  function reset(){setMessage(resetResearchAlerts()?"Invalid local alert data reset. Collection is off.":"Unable to reset local data.");setConfirmClear(false);}
  if (hideEmpty && !state.alerts.length) return null;
  return <ResearchAlertsView mode={mode} state={state} busy={busy} message={message} confirmClear={confirmClear} read={read} onRead={ids=>void markResearchAlertsRead(ids)} onDelete={id=>void removeResearchAlert(id)} onToggle={toggle} onCompare={()=>void check()} onClear={clear} onReset={reset} onCancel={()=>setConfirmClear(false)}/>;
}
