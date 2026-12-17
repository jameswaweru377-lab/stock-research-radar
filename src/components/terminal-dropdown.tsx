"use client";
import {useEffect,useLayoutEffect,useRef,useState,type ReactNode} from "react";

export function TerminalDropdown<T extends string>({label,value,options,onChange,children,title,disabled,showChevron=true,menuDescription}:{label:string;value:T;options:readonly {value:T;label:string;icon?:ReactNode;group?:string}[];onChange:(value:T)=>void;children:ReactNode;title?:string;disabled?:boolean;showChevron?:boolean;menuDescription?:ReactNode}) {
 const [open,setOpen]=useState(false);
 const root=useRef<HTMLDivElement>(null);
 const trigger=useRef<HTMLButtonElement>(null);
 const items=useRef<(HTMLButtonElement|null)[]>([]);
 useEffect(()=>{
  if(!open)return;
  const close=(event:PointerEvent)=>{if(!root.current?.contains(event.target as Node))setOpen(false);};
  document.addEventListener("pointerdown",close);
  return()=>document.removeEventListener("pointerdown",close);
 },[open]);
 // Menus hang from the right edge of their button; near a screen edge they slide back inside.
 const menu=useRef<HTMLDivElement>(null);
 useLayoutEffect(()=>{
  const el=menu.current;if(!open||!el)return;
  const edge=document.documentElement.clientWidth-12;
  if(el.getBoundingClientRect().left<12){el.style.left="0";el.style.right="auto";}
  const box=el.getBoundingClientRect(),shift=box.right>edge?Math.max(12-box.left,edge-box.right):0;
  if(shift)el.style.translate=shift+"px 0";
 },[open]);
 function show(){setOpen(true);requestAnimationFrame(()=>items.current[options.findIndex(option=>option.value===value)]?.focus());}
 return <div ref={root} className="terminal-dropdown" onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setOpen(false);}}
  onKeyDown={event=>{
   if(disabled)return;
   if(event.key==="Escape"&&open){event.preventDefault();event.stopPropagation();trigger.current?.focus();setOpen(false);}
   if(!["ArrowDown","ArrowUp","Home","End"].includes(event.key))return;
   event.preventDefault();
   if(!open){show();return;}
   const index=items.current.indexOf(document.activeElement as HTMLButtonElement);
   const next=event.key==="Home"?0:event.key==="End"?options.length-1:(index+(event.key==="ArrowDown"?1:-1)+options.length)%options.length;
   items.current[next]?.focus();
  }}>
  <button ref={trigger} type="button" className="terminal-dropdown-trigger" aria-label={label+": "+(options.find(option=>option.value===value)?.label??value)} aria-haspopup="menu" aria-expanded={open} title={title} disabled={disabled} onClick={()=>open?setOpen(false):show()}>{children}{showChevron&&<span aria-hidden="true">⌄</span>}</button>
  {open&&<div ref={menu} className="terminal-dropdown-menu" role="menu" aria-label={label}>
   {options.map((option,index)=><div key={option.value} role="none">
    {option.group&&option.group!==options[index-1]?.group&&<div className="terminal-dropdown-group" aria-hidden="true">{option.group}</div>}
    <button key={option.value} ref={element=>{items.current[index]=element;}} type="button" role="menuitemradio" aria-checked={value===option.value}
    onClick={()=>{onChange(option.value);trigger.current?.focus();setOpen(false);}}>{option.icon}{option.label}</button></div>)}
   {menuDescription&&<p className="terminal-dropdown-description" role="note">{menuDescription}</p>}
  </div>}
 </div>;
}
