"use client";
import {useEffect,useRef,useState} from "react";
import {browserModelAvailability,nativeBrowserModel,runBrowserAnalyst,type BrowserAnalystResult} from "../lib/studio/browser-analyst";
import type {AnalystBrief} from "../lib/studio/analyst";
export function BrowserAnalyst({brief}:{brief:AnalystBrief}){
 const [available,setAvailable]=useState<"checking"|"available"|"downloadable"|"downloading"|"unavailable">("checking");
 const [result,setResult]=useState<BrowserAnalystResult|null>(null);
 const [busy,setBusy]=useState(false);
 const controller=useRef<AbortController|null>(null);
 useEffect(()=>{let mounted=true;void browserModelAvailability(nativeBrowserModel()).then(status=>{if(mounted)setAvailable(status)});return()=>{mounted=false;controller.current?.abort()}},[]);
 const run=async()=>{
  if(busy)return;
  const api=nativeBrowserModel();if(!api)return;const request=new AbortController();controller.current=request;setBusy(true);setResult(null);
  const answer=await runBrowserAnalyst(brief,api,true,request.signal);
  if(!request.signal.aborted){setResult(answer);setBusy(false);setAvailable(await browserModelAvailability(api))}
 };
 return <div className="rounded-xl border border-[var(--line)] p-3 space-y-3">
 <h4 className="font-semibold">On-device AI research focus</h4>
 <p className="muted text-sm">A supported desktop browser can run its own language model. It selects important evidence and questions; it cannot create new facts, alter scores, or make trading decisions. No hosted AI subscription.</p>
 <p role="status" className="muted text-xs">{busy?"Preparing or running the local model. The initial download may take time.":available==="checking"?"Checking browser support…":available==="available"?"Local model ready.":available==="downloadable"||available==="downloading"?"Your browser supports a local model; an initial model download may be required.":"On-device AI is unavailable on this browser or device. The rule-based analysis still works."}</p>
 <button className="control" type="button" disabled={busy||available==="checking"||available==="unavailable"} onClick={()=>void run()}>{busy?"Working…":available==="downloadable"||available==="downloading"?"Download / run local AI":"Generate local AI focus"}</button>
 {busy&&<button className="control ml-2" type="button" onClick={()=>{controller.current?.abort();setBusy(false);setResult(null)}}>Cancel</button>}
 {result?.status==="unavailable"&&<p role="status" className="muted text-sm">{result.reason}</p>}
 {result?.status==="draft"&&<div aria-live="polite"><span className="badge" data-status="ok">AI-assisted draft</span><ol className="list-decimal pl-5 mt-2 space-y-2 text-sm">{result.focus.map(item=><li key={item.id}>{item.text}<p className="muted text-xs">{item.source}</p></li>)}</ol></div>}
 </div>;
}
