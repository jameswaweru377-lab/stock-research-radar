"use client";
import {useRef,type ComponentProps} from "react";

/** A GET form that searches as soon as a menu changes or typing pauses, so it needs no Search button. */
export function AutoSearchForm(props:ComponentProps<"form">){
 const timer=useRef<ReturnType<typeof setTimeout>>(undefined);
 return <form {...props} onChange={event=>{
  const form=event.currentTarget,typing=(event.target as HTMLElement).tagName==="INPUT";
  clearTimeout(timer.current);
  timer.current=setTimeout(()=>form.requestSubmit(),typing?600:0);
 }}/>;
}
