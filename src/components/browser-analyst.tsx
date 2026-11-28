"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {browserModelAvailability,nativeBrowserModel,runBrowserAnalyst,runBrowserModelDiagnostic,type BrowserAnalystResult,type BrowserModelAvailability} from "../lib/studio/browser-analyst";
import type {AnalystBrief} from "../lib/studio/analyst";
type Availability=BrowserModelAvailability|"checking";
type Verification="not-tested"|"validated"|"failed"|"cancelled";
type Busy="checking"|"diagnostic"|"analysis"|null;
const availabilityLabels:Record<Availability,string>={
 checking:"Checking browser support…", available:"Browser reports a local model is available. This is not proof of a successful inference.",
 downloadable:"Your browser reports a model download is available. You choose whether to download it.",
 downloading:"Your browser reports a model download is already in progress.",
 unavailable:"The browser model API is present, but no compatible model is available on this device.",
 unsupported:"The native on-device model API is not supported here.",
 "check-failed":"Browser model availability could not be confirmed. Check again before running inference.",
};
const verificationLabels:Record<Verification,string>={
 "not-tested":"Inference not yet verified on this page.",validated:"Inference validated on this page. This does not validate market predictions or data coverage.",
 failed:"The last inference could not be validated. No AI draft is accepted.",cancelled:"The last inference was cancelled. No AI draft is accepted.",
};
export function BrowserAnalystView({availability,verification,busy,result,onCheck,onDiagnostic,onRun,onCancel}:{availability:Availability;verification:Verification;busy:Busy;result:BrowserAnalystResult|null;onCheck:()=>void;onDiagnostic:()=>void;onRun:()=>void;onCancel:()=>void}){
 const canRun=!busy&&(availability==="available"||availability==="downloadable"||availability==="downloading");
 const download=availability==="downloadable"||availability==="downloading";
 return <div className="rounded-xl border border-[var(--line)] p-3 space-y-3">
 <h4 className="font-semibold">On-device AI research focus</h4>
 <p className="muted text-sm">A compatible browser can use its own local language model to select existing evidence and questions. It cannot add facts, change scores, or make trading decisions. No hosted AI service is connected. Deterministic analysis remains available.</p>
 <dl className="space-y-2 text-sm" aria-live="polite">
 <div><dt className="font-semibold">Browser readiness</dt><dd className="muted">{availabilityLabels[availability]}</dd></div>
 <div><dt className="font-semibold">Last local inference</dt><dd className="muted">{verificationLabels[verification]}</dd></div>
 </dl>
 <p className="muted text-xs">No model download starts on a readiness check. A browser-managed model download may require internet access, time and device storage. The synthetic device test uses only example evidence IDs, never your company research or portfolio. Test results are kept only on this page.</p>
 <div className="flex flex-wrap gap-2">
 <button className="control" type="button" disabled={busy!==null} onClick={onCheck}>Check browser support</button>
 <button className="control" type="button" disabled={!canRun} onClick={onDiagnostic}>{download?"Download model and run synthetic device test":"Run synthetic device test"}</button>
 <button className="control" type="button" disabled={!canRun} onClick={onRun}>{download?"Download model and generate local AI focus":"Generate local AI focus"}</button>
 {busy&&<button className="control" type="button" onClick={onCancel}>Cancel</button>}
 </div>
 {busy&&<p role="status" className="muted text-xs">{busy==="checking"?"Checking availability…":busy==="diagnostic"?"Running synthetic test locally…":"Preparing or running the local model…"}</p>}
 {result?.status==="unavailable"&&<p role="status" className="muted text-sm">{result.reason}</p>}
 {result?.status==="draft"&&<div aria-live="polite"><span className="badge" data-status="ok">Validated AI-assisted draft</span><ol className="list-decimal pl-5 mt-2 space-y-2 text-sm">{result.focus.map(item=><li key={item.id}>{item.text}<p className="muted text-xs">{item.source}</p></li>)}</ol></div>}
 </div>;
}
export function BrowserAnalyst({brief}:{brief:AnalystBrief}){
 const [availability,setAvailability]=useState<Availability>("checking");
 const [result,setResult]=useState<BrowserAnalystResult|null>(null);
 const [busy,setBusy]=useState<Busy>(null);
 const [verification,setVerification]=useState<Verification>("not-tested");
 const controller=useRef<AbortController|null>(null);
 const check=useCallback(async()=>{
  if(controller.current)return;
  const request=new AbortController();controller.current=request;setBusy("checking");setAvailability("checking");
  const status=await browserModelAvailability(nativeBrowserModel());
  if(!request.signal.aborted&&controller.current===request){setAvailability(status);setBusy(null);controller.current=null;}
 },[]);
 useEffect(()=>{void check();return()=>{controller.current?.abort();controller.current=null;}},[check]);
 const run=async(kind:"diagnostic"|"analysis")=>{
  if(controller.current||!(["available","downloadable","downloading"] as Availability[]).includes(availability))return;
  const api=nativeBrowserModel();if(!api){setAvailability("unsupported");setVerification("failed");setResult(null);return;}
  const request=new AbortController();controller.current=request;setBusy(kind);setResult(null);
  // Both model operations call create directly inside this click, never on readiness check.
  if(kind==="diagnostic"){
   const answer=await runBrowserModelDiagnostic(api,true,request.signal);
   if(request.signal.aborted||controller.current!==request)return;
   setVerification(answer.status==="validated"?"validated":"failed");
  }else{
   const answer=await runBrowserAnalyst(brief,api,true,request.signal);
   if(request.signal.aborted||controller.current!==request)return;
   setVerification(answer.status==="draft"?"validated":"failed");setResult(answer);
  }
  // Availability may have changed after a download or a failed inference.
  const status=await browserModelAvailability(api);
  if(!request.signal.aborted&&controller.current===request){setAvailability(status);setBusy(null);controller.current=null;}
 };
 const cancel=()=>{controller.current?.abort();controller.current=null;if(busy!=="checking"){setVerification("cancelled");setResult(null);}else setAvailability("check-failed");setBusy(null);};
 return <BrowserAnalystView availability={availability} verification={verification} busy={busy} result={result} onCheck={()=>void check()} onDiagnostic={()=>void run("diagnostic")} onRun={()=>void run("analysis")} onCancel={cancel}/>;
}
