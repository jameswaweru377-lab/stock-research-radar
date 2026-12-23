"use client";
import {useId,useState,type ReactNode} from "react";
import styles from "./market-map.module.css";

/** An inline title control for optional explanatory text, not data-state warnings. */
export function InfoDisclosure({label,children}:{label:string;children:ReactNode}){
 const id=useId();
 const [hovered,setHovered]=useState(false),[focused,setFocused]=useState(false),[pinned,setPinned]=useState(false);
 const open=hovered||focused||pinned;
 const dismiss=()=>{setHovered(false);setFocused(false);setPinned(false);};
 return <span className={styles.info} onPointerEnter={event=>{if(event.pointerType==="mouse")setHovered(true);}} onPointerLeave={()=>setHovered(false)}>
  <button type="button" className={styles.infoButton} aria-label={label} aria-expanded={open} aria-controls={id} aria-describedby={id}
    onFocus={event=>setFocused(event.currentTarget.matches(":focus-visible"))} onBlur={()=>{setFocused(false);setPinned(false);}} onClick={()=>setPinned(value=>!value)} onKeyDown={event=>{if(event.key==="Escape")dismiss();}}>i</button>
  <span id={id} role="tooltip" className={styles.infoPanel} hidden={!open}>{children}</span>
 </span>;
}
