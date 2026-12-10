"use client";
import { useEffect,useState } from "react";
import Link from "next/link";
import {DismissibleDetails} from "./dismissible-details";
export function AccountProfile(){
 const [account,setAccount]=useState<{id:string;email:string;name?:string;avatar?:string}|null>(null);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{const c=new AbortController();fetch("/api/account",{cache:"no-store",signal:c.signal}).then(r=>r.json()).then(v=>{if(!c.signal.aborted&&v.account?.id)setAccount(v.account);}).catch(()=>{});return()=>c.abort();},[]);
 async function logout(){if(!account)return;setBusy(true);try{const r=await fetch("/api/account",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"sign-out",accountId:account.id})});if(r.ok)window.location.replace("/login");else setBusy(false);}catch{setBusy(false);}}
 if(!account)return <Link href="/login" className="radar-icon-button" aria-label="Sign in" title="Sign in"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="8" r="3.5"/><path d="M4.5 20v-1a5 5 0 0 1 5-5h5a5 5 0 0 1 5 5v1"/></svg></Link>;
 return <DismissibleDetails style={{position:"relative"}}><summary aria-label="Account profile" title="Account profile" style={{listStyle:"none",cursor:"pointer",width:34,height:34,borderRadius:"50%",display:"grid",placeItems:"center",background:"#26644f",fontWeight:700,backgroundImage:account.avatar?`url("${account.avatar.replace(/["\\]/g,"")}")`:undefined,backgroundSize:"cover",color:account.avatar?"transparent":"white"}}>{account.name?.slice(0,1).toUpperCase()||account.email.slice(0,1).toUpperCase()}</summary><div style={{position:"absolute",right:0,top:44,minWidth:230,border:"1px solid var(--line)",background:"var(--panel)",color:"var(--ink)",padding:14,borderRadius:12,boxShadow:"0 12px 32px #0002",zIndex:50,display:"grid",gap:10}}><strong>{account.name||"My account"}</strong><span style={{fontSize:12,overflowWrap:"anywhere"}}>{account.email}</span><Link href="/account">Account &amp; preferences</Link><Link href="/my-investment">My Investment</Link><button type="button" className="control" disabled={busy} onClick={logout}>{busy?"Signing out…":"Sign out"}</button></div></DismissibleDetails>;
}
