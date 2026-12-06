"use client";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import {inspectPushBrowser,type PushBrowserStatus,type PushPermission} from "../lib/studio/browser-push-readiness";
import styles from "./web-push-controls.module.css";

type State={owner:"checking"|"disabled"|"sign-in"|"ready"|"unavailable";browser:"checking"|PushBrowserStatus;permission:PushPermission;secure:boolean|null;publicKey:string|null;count:number|null;local:boolean;keyMatches:boolean;registered:boolean|null;expiresAt:string|null};
export const initialPushState:State={owner:"checking",browser:"checking",permission:"unknown",secure:null,publicKey:null,count:null,local:false,keyMatches:false,registered:null,expiresAt:null};
const utc=new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"UTC"});
const validKey=(value:unknown):value is string=>typeof value==="string"&&/^[A-Za-z0-9_-]{87}$/.test(value);
function decodeKey(key:string){const binary=atob(key.replace(/-/g,"+").replace(/_/g,"/")+"=");const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);if(bytes.length!==65||bytes[0]!==4)throw Error("Invalid key");return bytes;}
function matches(sub:PushSubscription,key:string){try{if(!sub.options.applicationServerKey)return false;const actual=new Uint8Array(sub.options.applicationServerKey);const expected=decodeKey(key);return actual.length===expected.length&&actual.every((b,i)=>b===expected[i]);}catch{return false;}}
const endpoint="/api/account/push";
async function call(action:string,value?:string,signal?:AbortSignal,keys?:{p256dh:string;auth:string}):Promise<{ok:boolean;status:number;data:Record<string,unknown>|null}>{
  const response=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(value?{action,endpoint:value,...keys}:{action}),credentials:"same-origin",cache:"no-store",signal:signal??AbortSignal.timeout(12_000)});
  const raw=await response.text();if(raw.length>4096)throw Error("Invalid response");
  const data=JSON.parse(raw);return {ok:response.ok,status:response.status,data:data&&typeof data==="object"&&!Array.isArray(data)?data:null};
}
function expiry(value:unknown){return typeof value==="string"&&Number.isFinite(Date.parse(value))&&Date.parse(value)>Date.now()?new Date(value).toISOString():null;}
export function WebPushControlsView({state,busy,message,confirmAll,preview,onPreview,onCheck,onEnable,onDisable,onRevokeAll,onCancel}:{state:State;busy:boolean;message:string;confirmAll:boolean;preview:boolean;onPreview:()=>void;onCheck:()=>void;onEnable:()=>void;onDisable:()=>void;onRevokeAll:()=>void;onCancel:()=>void}){
  const ready=state.secure===true&&state.owner==="ready"&&state.browser==="ready"&&state.publicKey!==null&&state.permission!=="unknown"&&state.permission!=="denied"&&(!state.local||state.keyMatches&&state.permission==="granted");
  const active=ready&&state.permission==="granted"&&state.local&&state.registered===true&&state.keyMatches&&expiry(state.expiresAt)!==null;
  return <section className={`${styles.root} panel`} id="background-digest" aria-labelledby="background-digest-heading">
    <div className={styles.head}><div><p className="eyebrow">Optional · owner-only · separate consent</p><h2 id="background-digest-heading">Phone push</h2><p className="muted">Enable or renew this device to receive encrypted market alerts and daily reports. Alert text can appear on your lock screen.</p></div><span className="badge" data-status={active?"ok":"unavailable"}>{active?"Consent active on this device":ready&&!state.registered?"Setup available":"Not verified"}</span></div>
    <dl className={styles.grid}>
      <div><dt>Owner and storage</dt><dd>{state.owner==="ready"?"Verified for setup":state.owner==="sign-in"?"Owner sign-in required":state.owner==="checking"?"Checking…":state.owner==="disabled"?"Unavailable or not configured":"Unavailable"}</dd></div>
      <div><dt>Browser support</dt><dd>{state.browser==="ready"?"Ready to opt in":state.browser==="denied"?"Permission blocked":state.browser==="worker"?"Worker not ready":state.browser==="checking"?"Checking…":"Unsupported here"}</dd></div>
      <div><dt>Secure connection</dt><dd>{state.secure===null?"Checking…":state.secure?"Secure context":"HTTPS required"}</dd></div>
      <div><dt>Browser permission</dt><dd>{state.permission==="unknown"?"Unavailable":state.permission==="granted"?"Granted":state.permission==="denied"?"Blocked in browser settings":"Not requested yet"}</dd></div>
      <div><dt>This device</dt><dd>{active?"Browser and server consent match":!state.local?"No local subscription":!state.keyMatches?"Push key not verified":state.registered===null?"Server consent unknown":state.registered?"Consent not currently verified":"Not registered on server"}</dd></div>
      <div><dt>Active owner consents</dt><dd>{state.count===null?"Unavailable":`${state.count} of 4 devices`}</dd></div>
    </dl>
    {state.owner==="sign-in"&&<p className={styles.info}><Link className="underline" href="/account">Sign in to the verified owner account</Link>, then check readiness again.</p>}
    {state.local&&!state.keyMatches&&state.owner==="ready"&&<p className={styles.info}>An existing browser subscription does not match the current push key. Disable this device before enabling it again.</p>}
    {active&&state.expiresAt&&<p className={styles.info}>Consent expires <time dateTime={state.expiresAt}>{utc.format(new Date(state.expiresAt))} UTC</time>. Renew only by clicking the button. Existing consent is not proof of actual delivery.</p>}
    <div className={styles.actions}>
      <button className="control" type="button" onClick={onCheck} disabled={busy}>Check readiness</button>
      <button className="control" type="button" aria-expanded={preview} aria-controls="notification-preview" onClick={onPreview}>Preview notification in page</button>
      <button className="action" type="button" onClick={onEnable} disabled={!ready||busy}>{state.registered&&state.local&&state.keyMatches?"Renew 30-day consent":"Enable this device"}</button>
      <button className="control" type="button" onClick={onDisable} disabled={!state.local||busy}>Disable this device</button>
      {confirmAll?<><button className="control" type="button" disabled={busy||state.owner!=="ready"} onClick={onRevokeAll}>Confirm revoke all devices</button><button className="control" type="button" onClick={onCancel}>Cancel</button></>:<button className="control" type="button" onClick={onRevokeAll} disabled={busy||state.owner!=="ready"||state.count===0}>Revoke all devices</button>}
    </div>
    {preview&&<div id="notification-preview" className={styles.info} role="status"><p className="eyebrow">Local preview only</p><p className="font-semibold mt-1">Daily research report available</p><p>Open Stock Research Radar to review the latest archived US market session.</p><p className="mt-2">No report was generated and no notification was sent. This preview does not test the service worker, OS or push provider.</p></div>}
    {message&&<p className={styles.info} role="status">{message}</p>}
    <p className={styles.foot}>Delivery has not been independently verified on your device. The daily archive remains available in Reports. HTTPS, compatible browser/PWA, explicit permission and server setup are required. On supported iOS/iPadOS, use an installed Home Screen web app. A browser may still block or delay delivery. No paid push provider or native app is required.</p>
    <p className={styles.foot}>Consent lasts at most 30 days. Revoking stops future delivery attempts; a notification already in flight may still arrive. No permission is requested until you click Enable this device.</p>
  </section>;
}
export function WebPushControls(){
  const [state,setState]=useState(initialPushState);const [busy,setBusy]=useState(false);const [message,setMessage]=useState("");const [confirmAll,setConfirmAll]=useState(false);const [preview,setPreview]=useState(false);
  const worker=useRef<ServiceWorkerRegistration|null>(null);const current=useRef<PushSubscription|null>(null);const pending=useRef<AbortController|null>(null);
  const check=useCallback(async()=>{
    if(pending.current)return;
    const controller=new AbortController();pending.current=controller;setBusy(true);setMessage("");
    const timer=window.setTimeout(()=>controller.abort(),15_000);
    let browser:State["browser"]="unsupported",permission:PushPermission="unknown";let owner:State["owner"]="unavailable";let publicKey:string|null=null,count:number|null=null;let registered:boolean|null=null,expiresAt:string|null=null,keyMatches=false;
    try{
      // A new check must never reuse stale worker or subscription references.
      worker.current=null;current.current=null;
      const inspection=await inspectPushBrowser({secure:window.isSecureContext,origin:window.location.origin,pushSupported:"PushManager" in window,permission:"Notification" in window?Notification.permission:"unknown",getRegistration:"serviceWorker" in navigator?()=>navigator.serviceWorker.getRegistration("/"):undefined},controller.signal);
      browser=inspection.browser;permission=inspection.permission;
      if(controller.signal.aborted||pending.current!==controller)return;
      worker.current=inspection.registration;current.current=inspection.subscription;
      const response=await fetch(endpoint,{credentials:"same-origin",cache:"no-store",signal:controller.signal});
      if(response.status===401||response.status===403)owner="sign-in";
      else if(response.status===503)owner="disabled";
      else if(response.ok){
        const raw=await response.text();if(raw.length>4096)throw Error();const data=JSON.parse(raw);
        if(data?.status==="ready"&&validKey(data.publicKey)&&Number.isInteger(data.count)&&data.count>=0&&data.count<=4){decodeKey(data.publicKey);owner="ready";publicKey=data.publicKey;count=data.count;}
      }
      if(owner==="ready"&&current.current&&publicKey){
        keyMatches=matches(current.current,publicKey);
        const result=await call("alert-status",current.current.endpoint,controller.signal);
        if(result.ok&&result.data?.status==="registered"){expiresAt=expiry(result.data.expiresAt);registered=expiresAt!==null;}
        else if(result.ok&&result.data?.status==="not-registered")registered=false;
      }else if(owner==="ready")registered=false;
    }catch{/* Fail closed; never request permission or create an automatic subscription. */}
    finally{window.clearTimeout(timer);if(pending.current===controller){pending.current=null;setState({owner,browser,permission,secure:window.isSecureContext,publicKey,count,local:current.current!==null,keyMatches,registered,expiresAt});setBusy(false);}}
  },[]);
  useEffect(()=>{void check();return()=>{pending.current?.abort();pending.current=null;};},[check]);
  async function enable(){
    const reg=worker.current;const key=state.publicKey;
    if(busy||state.owner!=="ready"||state.browser!=="ready"||!reg||!key||!window.isSecureContext||Notification.permission==="denied")return;
    const previous=current.current;if(previous&&(!matches(previous,key)||Notification.permission!=="granted")){setMessage("Disable the existing device before enabling with the current push key.");return;}
    setBusy(true);setMessage("");let sub:PushSubscription|null=null;
    try{
      // Invoke PushManager.subscribe directly within this click; no automatic subscription on page load.
      sub=previous??await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decodeKey(key)});
      current.current=sub;
      if(Notification.permission!=="granted"||!matches(sub,key))throw Error("Browser consent not verified");
      const keys=sub.toJSON().keys;if(!keys?.p256dh||!keys.auth)throw Error("Missing browser encryption keys");
      const result=await call("subscribe-alerts",sub.endpoint,undefined,{p256dh:keys.p256dh,auth:keys.auth});
      const expiresAt=expiry(result.data?.expiresAt);
      if(!result.ok||result.data?.status!=="registered"||!expiresAt)throw Error("Consent storage failed");
      setState(s=>({...s,local:true,keyMatches:true,permission:"granted",registered:true,expiresAt,count:s.count===null?null:Math.min(4,s.count+(s.registered?0:1))}));
      setMessage("Device consent registered for encrypted alerts and daily reports. Actual notification delivery has not been verified.");
    }catch{
      let rolledBack=true;
      if(sub&&!previous){try{rolledBack=await sub.unsubscribe();}catch{rolledBack=false;}if(rolledBack)current.current=null;}
      setState(s=>({...s,local:current.current!==null,registered:previous?s.registered:false,permission:Notification.permission,browser:Notification.permission==="denied"?"denied":s.browser}));
      setMessage(rolledBack?"Consent could not be verified. Sign in, check readiness and try again. Any prior registered consent is unchanged.":"Registration could not be verified and browser rollback failed. Disable this device or revoke all devices before retrying.");
    }finally{setBusy(false);}
  }
  async function disable(){
    const sub=current.current;if(!sub||busy)return;setBusy(true);setMessage("");
    let local=false,server=false;
    try{local=await sub.unsubscribe();if(local)current.current=null;}catch{/* Server revocation still attempted. */}
    try{const result=await call("unsubscribe",sub.endpoint);server=result.ok&&result.data?.status==="revoked";}catch{/* Keep user informed if not verified. */}
    setState(s=>({...s,local:current.current!==null,registered:server?false:null,expiresAt:server?null:s.expiresAt,count:server&&s.count!==null?Math.max(0,s.count-(s.registered?1:0)):s.count}));
    setMessage(local&&server?"This device was revoked on the server and unsubscribed from browser push.":server?"Server consent revoked. The browser subscription could not be removed; future server attempts are stopped.":local?"Browser unsubscribed. Server revocation could not be confirmed; sign in and revoke all devices if needed.":"Revocation could not be confirmed. Retry or revoke all devices through the owner account.");setBusy(false);
  }
  async function revokeAll(){
    if(busy||state.owner!=="ready")return;if(!confirmAll){setConfirmAll(true);return;}
    setBusy(true);setMessage("");setConfirmAll(false);
    try{
      const result=await call("revoke-all");if(!result.ok||result.data?.status!=="revoked")throw Error();
      if(current.current){try{if(await current.current.unsubscribe())current.current=null;}catch{/* Server revocation is already confirmed. */}}
      setState(s=>({...s,count:0,local:current.current!==null,registered:false,expiresAt:null}));setMessage("All owner push consents were revoked. No further scheduled sends will be claimed; an in-flight notice may still arrive.");
    }catch{setMessage("Could not verify server revocation. Sign in and retry.");}finally{setBusy(false);}
  }
  return <WebPushControlsView state={state} busy={busy} message={message} confirmAll={confirmAll} preview={preview} onPreview={()=>setPreview(v=>!v)} onCheck={()=>void check()} onEnable={()=>void enable()} onDisable={()=>void disable()} onRevokeAll={()=>void revokeAll()} onCancel={()=>setConfirmAll(false)}/>;
}
