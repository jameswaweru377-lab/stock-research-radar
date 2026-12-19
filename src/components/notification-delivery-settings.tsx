"use client";
import {useEffect,useState} from "react";
const endpoint="/api/account/notifications/test";
type Status={inApp:string;telegram:string;webPush:string;reason?:string};
export function NotificationDeliverySettings(){
 const [status,setStatus]=useState<Status|null>(null),[result,setResult]=useState<Status|null>(null),[busy,setBusy]=useState(false);
 useEffect(()=>{
  const abort=new AbortController();
  fetch(endpoint,{cache:"no-store",signal:abort.signal}).then(async r=>{if(!r.ok)throw Error();setStatus(await r.json())}).catch(()=>{if(!abort.signal.aborted)setStatus({inApp:"Unavailable",telegram:"Unavailable",webPush:"Unavailable"})});
  return()=>abort.abort();
 },[]);
 async function send(){
  setBusy(true);setResult(null);
  try{const r=await fetch(endpoint,{method:"POST"});const data=await r.json();setResult(data.inApp?data:{inApp:"Failed",telegram:"Not attempted",webPush:"Not used",reason:"Owner access unavailable"});window.dispatchEvent(new Event("radar:server-notifications"))}
  catch{setResult({inApp:"Failed",telegram:"Not attempted",webPush:"Not used",reason:"Request unavailable"})}
  finally{setBusy(false)}
 }
 return <section className="panel terminal-content-card p-4"><h2>Alert delivery</h2>
 <p>In-app: {status?.inApp??"Checking…"}</p><p>Telegram: {status?.telegram??"Checking…"}</p><p>Phone push: {status?.webPush??"Checking…"}</p>
 {status?.webPush==="Not set up"&&<p role="note">No alert reaches your phone yet, even with “Phone push” ticked. Turn it on for this device under “Phone push device consent” on this page.</p>}
 <button className="control mt-2" type="button" disabled={busy||status?.inApp!=="Ready"} onClick={send}>{busy?"Sending…":"Send test notification"}</button>
 {result&&<div role="status" className="mt-2"><p>In-app: {result.inApp}</p><p>Telegram: {result.telegram}</p><p>Phone push: {result.webPush}</p>{result.reason&&<p>{result.reason}</p>}</div>}
 </section>
}
