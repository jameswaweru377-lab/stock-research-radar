"use client";
import {Children,useCallback,useEffect,useRef,useState,type ReactNode} from "react";
/** Slow auto-advancing row of cards. Pauses while hovered, focused or touched; no scrollbar; arrows to move by hand. */
export function StockCarousel({children,label,seconds=7}:{children:ReactNode;label:string;seconds?:number}){
 const track=useRef<HTMLDivElement>(null);
 const [paused,setPaused]=useState(false);
 const cards=Children.toArray(children).filter(Boolean);
 const step=useCallback((dir:1|-1)=>{
  const el=track.current;if(!el)return;
  const first=el.firstElementChild as HTMLElement|null;if(!first)return;
  const width=first.offsetWidth+12,max=el.scrollWidth-el.clientWidth;
  if(max<=4)return;
  const next=el.scrollLeft+dir*width;
  el.scrollTo({left:dir===1&&el.scrollLeft>=max-4?0:Math.max(0,Math.min(max,next)),behavior:"smooth"});
 },[]);
 useEffect(()=>{
  if(paused||window.matchMedia("(prefers-reduced-motion: reduce)").matches)return;
  const id=window.setInterval(()=>{if(document.visibilityState==="visible")step(1);},seconds*1000);
  return()=>window.clearInterval(id);
 },[paused,seconds,step]);
 if(!cards.length)return null;
 return <div className="stock-carousel" role="region" aria-roledescription="carousel" aria-label={label}
  onMouseEnter={()=>setPaused(true)} onMouseLeave={()=>setPaused(false)} onFocusCapture={()=>setPaused(true)} onBlurCapture={()=>setPaused(false)} onTouchStart={()=>setPaused(true)}>
  <div className="stock-carousel-track" ref={track}>{cards.map((card,i)=><div className="stock-carousel-card" key={i}>{card}</div>)}</div>
  {cards.length>1&&<><button type="button" className="stock-carousel-arrow" data-dir="prev" aria-label="Previous card" onClick={()=>step(-1)}>‹</button><button type="button" className="stock-carousel-arrow" data-dir="next" aria-label="Next card" onClick={()=>step(1)}>›</button></>}
 </div>;
}
