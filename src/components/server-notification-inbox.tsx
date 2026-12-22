"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {createNotificationReader,type ServerNotifications,type InboxView} from "@/lib/notification-reader";
import {LoadingSkeleton} from "./loading-skeleton";
import Link from "next/link";
export type {ServerRow} from "@/lib/notification-reader";
const reader=createNotificationReader();
export const serverNotificationEvent="radar:server-notifications";
const event=serverNotificationEvent;
export function useServerNotifications(page=0,view:InboxView="unread"){
 const [reading,setReading]=useState<{page:number;view:InboxView;value:ServerNotifications|null}>();
 const generation=useRef(0);
 // Invalidate pending responses on page change or unmount, using the live counter.
 const invalidate=useCallback(()=>{generation.current++;},[]);
 const refresh=useCallback(async()=>{
  if(document.hidden)return;
  const current=++generation.current;
  const value=await reader.read(page,view);
  if(current===generation.current)setReading({page,view,value});
 },[page,view]);
 useEffect(()=>{
  const timer=window.setInterval(refresh,60_000);
  window.addEventListener("focus",refresh);window.addEventListener(event,refresh);document.addEventListener("visibilitychange",refresh);
  const first=window.setTimeout(refresh,0);
  return()=>{invalidate();clearTimeout(first);clearInterval(timer);window.removeEventListener("focus",refresh);window.removeEventListener(event,refresh);document.removeEventListener("visibilitychange",refresh)};
 },[refresh,invalidate]);
 return {state:reading?.page===page&&reading.view===view?reading.value:undefined,refresh};
}
/** Mark one server notification (or all of them) read. */
export async function markServerNotifications(id?:string){
 const r=await fetch("/api/account/notifications",{method:"POST",keepalive:true,headers:{"Content-Type":"application/json"},body:JSON.stringify(id?{action:"read",id}:{action:"read-all"})});
 if(!r.ok){await r.body?.cancel().catch(()=>{});throw Error("Read status unavailable");}
 reader.invalidate();
 window.dispatchEvent(new Event(event));
}
export function ServerNotificationInbox(){
 const [page,setPage]=useState(0),[error,setError]=useState("");
 const {state}=useServerNotifications(page);
 async function mark(id?:string){
  try{await markServerNotifications(id);setError("");}catch{setError("Read status unavailable")}
 }
 return <section className="panel terminal-content-card p-4">
  <div className="flex justify-between gap-2"><h2>Account inbox {state? <small>{state.unread} unread</small>:null}</h2><button className="control" disabled={!state?.unread} onClick={()=>mark()}>Mark all read</button></div>
  {error&&<p role="status">{error}</p>}
  {!state?<LoadingSkeleton rows={3} label="Loading your notifications"/>:state.rows.length===0?<p className="muted">No notifications yet.</p>:<ul>{state.rows.map(row=><li className="border-b border-[var(--line)] py-3" key={row.id}><strong>{row.title}</strong>{!row.read_at&&<span className="badge ml-2">Unread</span>}<p>{row.body}</p>{row.push_status&&row.push_status!=="claimed"&&<p className="muted text-sm">Phone: {row.push_status}</p>}{row.telegram_status&&row.telegram_status!=="claimed"&&<p className="muted text-sm">{row.telegram_status}</p>}<p className="muted text-sm">{row.data.source} · {row.data.asOf}</p><div className="flex gap-2"><Link className="control" href={row.url}>Open</Link>{!row.read_at&&<button className="control" onClick={()=>mark(row.id)}>Read</button>}</div></li>)}</ul>}
  <div className="flex gap-2"><button className="control" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Previous</button><button className="control" disabled={state?.rows.length!==25} onClick={()=>setPage(p=>p+1)}>Next</button></div>
 </section>;
}
