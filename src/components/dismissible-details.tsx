"use client";
import {useEffect,useRef,type ComponentProps} from "react";
export function DismissibleDetails({children,...props}:ComponentProps<"details">){
 const ref=useRef<HTMLDetailsElement>(null);
 useEffect(()=>{
  const outside=(event:PointerEvent)=>{const el=ref.current;if(el?.open&&event.target instanceof Node&&!el.contains(event.target))el.open=false;};
  const escape=(event:KeyboardEvent)=>{const el=ref.current;if(event.key==="Escape"&&el?.open){el.open=false;el.querySelector("summary")?.focus();}};
  document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);
  return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);};
 },[]);
 return <details {...props} ref={ref}>{children}</details>;
}
/** Closes an action menu on Escape or a press elsewhere. Wrap the button and its menu in [data-menu]. */
export function useDismissMenu(open:boolean,close:()=>void){
 useEffect(()=>{
  if(!open)return;
  const trigger=()=>document.querySelector<HTMLElement>('[data-menu] [aria-expanded="true"]');
  const outside=(event:PointerEvent)=>{if(event.target instanceof Node&&!trigger()?.closest("[data-menu]")?.contains(event.target))close();};
  const escape=(event:KeyboardEvent)=>{if(event.key==="Escape"){trigger()?.focus();close();}};
  document.addEventListener("pointerdown",outside);document.addEventListener("keydown",escape);
  return()=>{document.removeEventListener("pointerdown",outside);document.removeEventListener("keydown",escape);};
 },[open,close]);
}
