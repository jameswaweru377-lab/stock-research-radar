"use client";
import {useEffect,useId,useRef,useSyncExternalStore} from "react";
import {finishWatchlistChoice,readWatchlistChoice,subscribeWatchlistChoice} from "../lib/watchlist-choice";
import styles from "./watchlist-chooser.module.css";

function CategoryIcon({kind}:{kind:"normal"|"volatile"|"close"|"arrow"|"check"|"remove"}){
 const paths={normal:<><path d="M6 3h12v18l-6-4-6 4z"/><path d="M9 8h6"/></>,volatile:<><path d="M2 17 7 10l5 5 5-10 5 4"/><path d="M17 5h5v5"/></>,close:<path d="m6 6 12 12M18 6 6 18"/>,arrow:<path d="m9 5 7 7-7 7"/>,check:<path d="m5 12 4 4L19 6"/>,remove:<><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5m4-5v5"/></>} as const;
 return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">{paths[kind]}</svg>;
}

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
   <header className={styles.header}>
    <div className={styles.identity}><span className={styles.eyebrow}>WATCHLIST</span><span className={styles.ticker}>{request.symbol}</span></div>
    <button type="button" className={styles.close} aria-label="Close watchlist chooser" onClick={()=>finishWatchlistChoice(request,null)}><CategoryIcon kind="close"/></button>
   </header>
   <h2 id={title} className={styles.title}>{request.current?"Manage "+request.symbol:"Watch "+request.symbol+"?"}</h2>
   <p id={description} className={styles.description}>{request.current?"Choose where to keep this stock. You can move it at any time.":"Choose a list to add this stock to."}</p>
   <div className={styles.choices}>
    <button type="button" className={styles.choice} data-kind="normal" data-current={request.current==="normal"||undefined} onClick={()=>finishWatchlistChoice(request,"normal")}>
     <span className={styles.categoryIcon}><CategoryIcon kind="normal"/></span>
     <span className={styles.choiceText}><b>Normal</b><small>Your everyday stock watchlist</small></span>
     {request.current==="normal"?<span className={styles.current}><CategoryIcon kind="check"/>Current</span>:<span className={styles.arrow}><CategoryIcon kind="arrow"/></span>}
    </button>
    <button type="button" className={styles.choice} data-kind="volatile" data-current={request.current==="volatile"||undefined} onClick={()=>finishWatchlistChoice(request,"volatile")}>
     <span className={styles.categoryIcon}><CategoryIcon kind="volatile"/></span>
     <span className={styles.choiceText}><b>Volatile</b><small>Stocks you want to monitor separately</small></span>
     {request.current==="volatile"?<span className={styles.current}><CategoryIcon kind="check"/>Current</span>:<span className={styles.arrow}><CategoryIcon kind="arrow"/></span>}
    </button>
   </div>
   <footer className={styles.actions}>
    {request.current&&<button type="button" className={styles.remove} onClick={()=>finishWatchlistChoice(request,"remove")}><CategoryIcon kind="remove"/>Remove from watchlist</button>}
    <button ref={cancel} type="button" className={styles.cancel} onClick={()=>finishWatchlistChoice(request,null)}>Cancel</button>
   </footer>
  </>}
 </dialog>;
}
