"use client";

import Link from "next/link";
import {useEffect,useRef,useState} from "react";
import type {WorthKnowingItem} from "../lib/market/worth-knowing";

/** How long each note stays before the next one. */
export const ROTATE_MS=30_000;

/**
 * One calm note at a time about today's movers. It moves on every 30 seconds, stops while the pointer
 * or keyboard focus is on it or when paused, and only fades when the reader allows motion.
 */
export function WorthKnowingCard({items,onSelect}:{items:readonly WorthKnowingItem[];onSelect?:(symbol:string)=>void}){
 const [key,setKey]=useState<string|null>(null);
 const [paused,setPaused]=useState(false);
 const [holding,setHolding]=useState(false);
 const [stepped,setStepped]=useState(false);
 const ref=useRef<HTMLElement>(null);
 const found=items.findIndex(item=>item.key===key);
 const index=found<0?0:found,item=items[index];
 const go=(step:number)=>{if(!items.length)return;setKey(items[(index+step+items.length)%items.length].key);setStepped(true);};
 // The notes are rebuilt on every refresh, so the timer reads the latest keys from a ref instead of restarting.
 const keys=useRef<string[]>([]);
 useEffect(()=>{keys.current=items.map(note=>note.key);});
 const moving=items.length>1&&!paused&&!holding;
 useEffect(()=>{
  if(!moving)return;
  const timer=window.setInterval(()=>{
   if(document.visibilityState!=="visible")return;
   setKey(current=>{const list=keys.current;if(!list.length)return current;const at=list.indexOf(current??"");return list[((at<0?0:at)+1)%list.length];});
  },ROTATE_MS);
  return()=>window.clearInterval(timer);
 },[moving,key]);
 if(!item)return null;
 return <section ref={ref} className="d-block worth-knowing" data-kind="energy" aria-roledescription="carousel" aria-label="Worth knowing now"
  onMouseEnter={()=>setHolding(true)} onMouseLeave={()=>setHolding(false)}
  onFocus={()=>setHolding(true)} onBlur={event=>{if(!ref.current?.contains(event.relatedTarget as Node|null))setHolding(false);}}>
  <p className="worth-knowing-eyebrow">Worth knowing now{items.length>1&&<span> · {index+1} of {items.length}</span>}</p>
  <div key={item.key} className="worth-knowing-note" data-note={item.kind} aria-live={stepped||!moving?"polite":"off"} aria-atomic="true">
   <h2 className="d-h2">{item.title}</h2>
   <p>{item.text}</p>
   {(item.symbol&&onSelect||item.link)&&<p className="worth-knowing-links">
    {item.symbol&&onSelect&&<button type="button" onClick={()=>onSelect(item.symbol!)}>Take a closer look at {item.symbol}</button>}
    {item.link&&<Link prefetch={false} href={item.link.href}>{item.link.label}</Link>}
   </p>}
  </div>
  {items.length>1&&<div className="worth-knowing-controls">
   <button type="button" onClick={()=>go(-1)} aria-label="Previous note">‹</button>
   <span className="worth-knowing-dots" aria-hidden="true">{items.map((other,i)=><i key={other.key} data-on={i===index}/>)}</span>
   <button type="button" onClick={()=>go(1)} aria-label="Next note">›</button>
   <button type="button" className="worth-knowing-pause" aria-pressed={paused} onClick={()=>setPaused(on=>!on)}>{paused?"Play":"Pause"}</button>
  </div>}
 </section>;
}
