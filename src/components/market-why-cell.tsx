"use client";
import {useEffect,useId,useRef,type CSSProperties} from "react";
import type {SessionFacts} from "../lib/facts";
import styles from "./market-why-cell.module.css";

export function MarketWhyCell({symbol,facts}:{symbol:string;facts?:SessionFacts}){
 const id=useId();
 const anchorStyle={"--why-anchor":"--market-why-"+id.replace(/[^\w-]/g,"-")} as CSSProperties;
 const panel=useRef<HTMLDivElement>(null);
 const hovered=useRef(false);
 const timer=useRef<ReturnType<typeof setTimeout>|null>(null);
 const filings=(facts?.risk?.recent??[]).filter(filing=>filing.label.trim()).slice(0,2);
 const headline=facts?.news?.status==="ok"
  ? facts.news.links.find(item=>item.title.trim()&&item.url)
  : undefined;

 function cancelClose(){
  if(timer.current!==null){clearTimeout(timer.current);timer.current=null;}
 }
 function closeAfterHover(){
  if(!hovered.current)return;
  cancelClose();
  // The pointer can cross the small gap between the button and the top-layer panel.
  timer.current=setTimeout(()=>{
   const element=panel.current;
   if(hovered.current&&element?.matches(":popover-open")&&!element.contains(document.activeElement))element.hidePopover();
  },220);
 }
 useEffect(()=>()=>{if(timer.current!==null)clearTimeout(timer.current);},[]);

 if(!filings.length&&!headline)return "—";

 return <>
  <button type="button" className={styles.trigger} style={anchorStyle} aria-label={"Check why "+symbol} popoverTarget={id}
   onPointerEnter={event=>{
    if(event.pointerType!=="mouse")return;
    cancelClose();
    const element=panel.current;
    if(!element?.showPopover||element.matches(":popover-open"))return;
    element.showPopover();
    hovered.current=true;
   }}
   onPointerLeave={event=>{if(event.pointerType==="mouse")closeAfterHover();}}
   onClick={event=>{
    if(!hovered.current||!panel.current?.matches(":popover-open"))return;
    // A click pins an already hovered explanation instead of closing it.
    event.preventDefault();
    hovered.current=false;
    cancelClose();
   }}>Check</button>
  <div ref={panel} id={id} popover="auto" className={styles.panel} style={anchorStyle} role="region" aria-label={"Related evidence for "+symbol}
   onPointerEnter={cancelClose}
   onPointerLeave={event=>{if(event.pointerType==="mouse")closeAfterHover();}}
   onFocus={cancelClose}
   onToggle={event=>{if(event.newState==="closed"){hovered.current=false;cancelClose();}}}
   onClick={event=>event.stopPropagation()}>
   <header><strong>Why {symbol} moved</strong><button type="button" className={styles.close} popoverTarget={id} popoverTargetAction="hide" aria-label="Close explanation">×</button></header>
   <p>Related filings or news. They don’t prove what caused the move.</p>
   <ul>
    {filings.map((filing,index)=><li key={filing.url||filing.form+filing.date+index}>
     {filing.url?<a href={filing.url} target="_blank" rel="noopener noreferrer">{filing.label}</a>:<span>{filing.label}</span>}
     <small>{filing.form} · {filing.date} · SEC</small>
    </li>)}
    {headline&&<li><a href={headline.url} target="_blank" rel="noopener noreferrer">{headline.title}</a><small>Related news</small></li>}
   </ul>
  </div>
 </>;
}
