"use client";
import {useCallback,useEffect,useState} from "react";
import {LoadingSkeleton} from "./loading-skeleton";
import Link from "next/link";
export type ServerRow={id:string;title:string;body:string;url:string;created_at:string;read_at:string|null;telegram_status?:string|null;push_status?:string|null;data:{source:string;asOf:string}};
export const serverNotificationEvent="radar:server-notifications";
const event=serverNotificationEvent;
export function useServerNotifications(page=0){
 const [state,setState]=useState<{rows:ServerRow[];unread:number}|null|undefined>(undefined);
 const refresh=useCallback(async()=>{
  if(document.hidden)return;
  try{const r=await fetch("/api/account/notifications?page="+page,{cache:"no-store"});if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error();}const data=await r.json();if(!Array.isArray(data.rows)||!Number.isInteger(data.unread))throw Error();setState(data)}catch{setState(null)}
 },[page]);
 useEffect(()=>{
  const timer=window.setInterval(refresh,60_000);
  window.addEventListener("focus",refresh);window.addEventListener(event,refresh);document.addEventListener("visibilitychange",refresh);
  const first=window.setTimeout(refresh,0);
  return()=>{clearTimeout(first);clearInterval(timer);window.removeEventListener("focus",refresh);window.removeEventListener(event,refresh);document.removeEventListener("visibilitychange",refresh)};
 },[refresh]);
 return {state,refresh};
}
export function NotificationBadge(){
 const {state}=useServerNotifications();
 return state&&state.unread>0?<span aria-label={state.unread+" unread"} style={{position:"absolute",top:0,right:0,minWidth:16,height:16,borderRadius:12,background:"#dc2626",color:"white",fontSize:10,textAlign:"center",lineHeight:"16px"}}>{state.unread>99?"99+":state.unread}</span>:null;
}
/** Mark one server notification (or all of them) read. */
export async function markServerNotifications(id?:string){
 const r=await fetch("/api/account/notifications",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(id?{action:"read",id}:{action:"read-all"})});
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("Read status unavailable");}
 window.dispatchEvent(new Event(event));
}
export function ServerNotificationInbox(){
 const [page,setPage]=useState(0),[error,setError]=useState("");
 const {state}=useServerNotifications(page);
 async function mark(id?:string){
  try{const r=await fetch("/api/account/notifications",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(id?{action:"read",id}:{action:"read-all"})});if(!r.ok)throw Error();setError("");window.dispatchEvent(new Event(event))}catch{setError("Read status unavailable")}
 }
 return <section className="panel terminal-content-card p-4">
  <div className="flex justify-between gap-2"><h2>Account inbox {state? <small>{state.unread} unread</small>:null}</h2><button className="control" disabled={!state?.unread} onClick={()=>mark()}>Mark all read</button></div>
  {error&&<p role="status">{error}</p>}
  {!state?<LoadingSkeleton rows={3} label="Loading your notifications"/>:state.rows.length===0?<p className="muted">No notifications yet.</p>:<ul>{state.rows.map(row=><li className="border-b border-[var(--line)] py-3" key={row.id}><strong>{row.title}</strong>{!row.read_at&&<span className="badge ml-2">Unread</span>}<p>{row.body}</p>{row.push_status&&row.push_status!=="claimed"&&<p className="muted text-sm">Phone: {row.push_status}</p>}{row.telegram_status&&row.telegram_status!=="claimed"&&<p className="muted text-sm">{row.telegram_status}</p>}<p className="muted text-sm">{row.data.source} · {row.data.asOf}</p><div className="flex gap-2"><Link className="control" href={row.url}>Open</Link>{!row.read_at&&<button className="control" onClick={()=>mark(row.id)}>Read</button>}</div></li>)}</ul>}
  <div className="flex gap-2"><button className="control" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</button><button className="control" disabled={state?.rows.length!==25} onClick={()=>setPage(p=>p+1)}>Next</button></div>
 </section>;
}
