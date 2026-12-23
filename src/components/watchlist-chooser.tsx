"use client";
import {useEffect,useId,useRef,useSyncExternalStore} from "react";
import {finishWatchlistChoice,readWatchlistChoice,subscribeWatchlistChoice} from "../lib/watchlist-choice";
import styles from "./watchlist-chooser.module.css";

export function WatchlistChooser(){
 const request=useSyncExternalStore(subscribeWatchlistChoice,readWatchlistChoice,()=>null);
 const dialog=useRef<HTMLDialogElement>(null),cancel=useRef<HTMLButtonElement>(null),title=useId(),description=useId();
 useEffect(()=>{
  const element=dialog.current;if(!element)return;
  if(request&&!element.open){element.showModal();cancel.current?.focus();}
  else if(!request&&element.open)element.close();
 },[request]);
 return <dialog ref={dialog} className={styles.dialog} aria-labelledby={title} aria-describedby={description}
   onCancel={event=>{event.preventDefault();if(request)finishWatchlistChoice(request,null);}}
   onClose={()=>{if(request)finishWatchlistChoice(request,null);}}>
  {request&&<>
   <div className={styles.eyebrow}>WATCHLIST · {request.symbol}</div>
   <h2 id={title} className="d-h2">{request.current?"Manage "+request.symbol:"Watch "+request.symbol+"?"}</h2>
   <p id={description} className="d-note">{request.current?"Currently in your "+(request.current==="normal"?"Normal":"Volatile")+" watchlist. Choose where to keep it.":"Choose which watchlist to add this stock to."}</p>
   <div className={styles.choices}>
    <button type="button" className={styles.choice} onClick={()=>finishWatchlistChoice(request,"normal")}><b>Normal</b><small>Regular stocks you follow{request.current==="normal"?" · Current":""}</small></button>
    <button type="button" className={styles.choice} onClick={()=>finishWatchlistChoice(request,"volatile")}><b>Volatile</b><small>Stocks you want to monitor separately{request.current==="volatile"?" · Current":""}</small></button>
   </div>
   <div className={styles.actions}>{request.current&&<button type="button" className={styles.remove} onClick={()=>finishWatchlistChoice(request,"remove")}>Remove from watchlist</button>}<button ref={cancel} type="button" className="d-btn" data-soft onClick={()=>finishWatchlistChoice(request,null)}>Cancel</button></div>
  </>}
 </dialog>;
}
