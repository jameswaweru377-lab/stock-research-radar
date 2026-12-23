"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import {accountMark,currentHoldings,holdingsSync,readAccountDays,saveHoldings,type AccountDay} from "@/lib/holdings-account";
import {readHistory} from "@/lib/personal-holdings";
import {removedHoldingKeys} from "@/lib/personal-holdings-removals";
import {updateEvent} from "./personal-holdings";
import styles from "./personal-holdings.module.css";
import {formatHoldingMoney} from "@/lib/portfolio-visuals";

type Account={id:string;days:AccountDay[];mark:string|null};
async function call(body?:object):Promise<{id:string;days:AccountDay[]}>{
 const response=await fetch("/api/account/holdings",{cache:"no-store",credentials:"same-origin",...(body?{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)}:{})}).catch(()=>null);
 const data=await response?.json().catch(()=>null) as {accountId?:unknown;days?:unknown;error?:unknown}|null|undefined;
 if(!response?.ok||typeof data?.accountId!=="string")throw new Error(typeof data?.error==="string"?data.error:"Your account could not be reached. Your browser copy is unchanged.");
 return {id:data.accountId,days:readAccountDays(data.days)};
}
const day=(value:string|null)=>value?new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(value+"T12:00:00Z")):"no date";

/** Copies My Holdings to the owner's account for the phone app. The first copy needs a click; later edits follow it. */
export function HoldingsAccountPanel({storageKey,removalKey,raw,removalRaw}:{storageKey:string;removalKey:string;raw:string|null;removalRaw:string|null}){
 const markKey=storageKey+":account",working=useRef(false);
 const [account,setAccount]=useState<Account|null>(null),[problem,setProblem]=useState(""),[busy,setBusy]=useState(true),[deleting,setDeleting]=useState(false);
 const browser=useMemo(()=>{const history=readHistory(raw);return {history,removed:[...removedHoldingKeys(history.at(-1),removalRaw)]};},[raw,removalRaw]);
 const sync=account?holdingsSync(browser,account.days,account.mark):null;

 /** Remembers that this browser and the account last matched at this version. */
 const know=useCallback((id:string,days:AccountDay[],mark:string|null=accountMark(days))=>{
  if(mark!==null)window.localStorage.setItem(markKey,mark);
  setAccount({id,days,mark});
 },[markKey]);
 const run=useCallback(async(task:()=>Promise<void>)=>{
  if(working.current)return;
  working.current=true;setBusy(true);setProblem("");
  try{await task();}catch(error){setProblem(error instanceof Error&&!(error instanceof DOMException)?error.message:"Not saved. Check browser storage permissions.");}
  working.current=false;setBusy(false);
 },[]);
 const load=useCallback(()=>run(async()=>{const {id,days}=await call();setAccount({id,days,mark:window.localStorage.getItem(markKey)});}),[run,markKey]);
 const save=useCallback(()=>run(async()=>{
  if(!account)return;
  await saveHoldings(browser,account.days,{read:async()=>(await call()).days,send:async body=>(await call({accountId:account.id,...body})).days},days=>know(account.id,days));
 }),[run,account,browser,know]);
 useEffect(()=>{const timer=window.setTimeout(()=>void load());return()=>window.clearTimeout(timer);},[load]);
 // Once the owner has saved a copy, edits made here follow it. A failed save waits for "Try again".
 useEffect(()=>{
  if(sync!=="ahead"||busy||problem)return;
  const timer=window.setTimeout(()=>void save());
  return()=>window.clearTimeout(timer);
 },[sync,busy,problem,save]);

 const takeAccount=()=>void run(async()=>{
  if(!account)return;
  if(window.localStorage.getItem(storageKey)!==raw)throw new Error("Holdings in this browser changed. Check them, then choose again.");
  const latest=account.days.at(-1);
  window.localStorage.setItem(storageKey,JSON.stringify(account.days.map(({day,rows})=>({day,rows}))));
  if(latest)window.localStorage.setItem(removalKey,JSON.stringify({day:latest.day,keys:latest.removed}));
  know(account.id,account.days);
  window.dispatchEvent(new Event(updateEvent));
 });
 const remove=()=>void run(async()=>{
  if(!account)return;
  const {id,days}=await call({accountId:account.id,action:"delete-all",confirmation:"delete-account-holdings"});
  window.localStorage.removeItem(markKey);
  setAccount({id,days,mark:null});setDeleting(false);
 });
 // Dollars, as recorded, so the two copies stay comparable when the exchange rate is down.
 const usd=(cents:number)=>formatHoldingMoney(cents,"USD",null);
 const describe=(copy:ReturnType<typeof currentHoldings>)=>`${day(copy.day)}, ${copy.rows.length} ${copy.rows.length===1?"holding":"holdings"}, recorded value ${copy.total===null?usd(copy.known)+" with "+copy.missing+" missing":usd(copy.total)}`;
 const latest=account?.days.at(-1),here=currentHoldings(browser.history.at(-1),browser.removed),there=currentHoldings(latest,latest?.removed??[]);

 return <section className={"d-block "+styles.card+" "+styles.entry} aria-labelledby="holdings-account" aria-busy={busy}>
  <div className={styles.sectionHead}><span className={styles.eyebrow}>Your account</span><h2 id="holdings-account" className="d-h2">Holdings on your phone</h2></div>
  {busy&&<p role="status">{account?"Saving…":"Checking your account…"}</p>}
  {!busy&&problem&&<><p role="alert">{problem}</p><button className="d-btn" type="button" onClick={()=>void load()}>Try again</button></>}
  {!busy&&!problem&&<>
   {sync==="empty"&&<p>Add your first snapshot below. You can then save it to your account and see it in the Android app.</p>}
   {sync==="unsaved"&&<>
    <p>Save a copy to your private Radar account to see it in the Android app. It includes every saved date with its account names, holdings, share counts, values, reported changes and removals. This browser keeps its own copy.</p>
    <p className="d-note">After this, changes you make here are saved to your account too.</p>
    <button className="d-btn" type="button" onClick={()=>void save()}>Save holdings to my account</button>
   </>}
   {sync==="same"&&<p role="status">Saved to your account. The Android app shows your holdings from {day(there.day)}.</p>}
   {sync==="ahead"&&<p role="status">Saving your latest changes…</p>}
   {sync==="restore"&&<><p>Your account has holdings from {describe(there)}. This browser has none.</p><button className="d-btn" type="button" onClick={takeAccount}>Copy them to this browser</button></>}
   {sync==="conflict"&&<>
    <p>This browser and your account are different. Choose which one to keep. The other one is replaced.</p>
    <ul><li>This browser: {describe(here)}, {browser.history.length} saved {browser.history.length===1?"date":"dates"}.</li><li>Your account: {describe(there)}, {account!.days.length} saved {account!.days.length===1?"date":"dates"}.</li></ul>
    <div className={styles.tabs}><button className="d-btn" type="button" onClick={()=>void save()}>Keep this browser’s copy</button><button className="d-btn" type="button" onClick={takeAccount}>Keep my account’s copy</button></div>
   </>}
   {!!account?.days.length&&(deleting
    ?<><p>Delete the account copy? The Android app will show no holdings. This browser’s copy stays.</p><div className={styles.tabs}><button className="d-btn" type="button" onClick={()=>setDeleting(false)}>Cancel</button><button className="d-btn" type="button" onClick={remove}>Yes, delete the account copy</button></div></>
    :<button className="d-btn" type="button" onClick={()=>setDeleting(true)}>Delete the account copy</button>)}
  </>}
 </section>;
}
