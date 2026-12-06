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
