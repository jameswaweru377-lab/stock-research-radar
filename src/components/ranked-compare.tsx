"use client";
import {useRef,useSyncExternalStore} from "react";
import Link from "next/link";
import {CompanyLogo} from "./company-logo";
import {CurrencyAmount} from "./currency";

export type CompareStock={symbol:string;name:string;kind:string;industry:string;position:number;score:number;price:number|null;change:number|null;growth:number|null;pe:number|null;trend:number|null;parts:{label:string;color:string;value:number|null}[]};
export const COMPARE_MAX=3;
/** Kept outside the page, so ticks survive sorting, filtering and turning pages. */
let picked:readonly CompareStock[]=[];
const none:readonly CompareStock[]=[],listeners=new Set<()=>void>();
const set=(next:readonly CompareStock[])=>{picked=next;listeners.forEach(tell=>tell());};
const usePicked=()=>useSyncExternalStore(tell=>{listeners.add(tell);return()=>listeners.delete(tell);},()=>picked,()=>none);
const drop=(symbol:string)=>set(picked.filter(s=>s.symbol!==symbol));

export function CompareTick({stock}:{stock:CompareStock}){
 const list=usePicked(),on=list.some(s=>s.symbol===stock.symbol),full=!on&&list.length>=COMPARE_MAX;
 return <label className="rk-tick" title={full?"You can compare three at a time":"Compare "+stock.name}><input type="checkbox" checked={on} disabled={full} aria-label={"Compare "+stock.symbol} onChange={()=>on?drop(stock.symbol):set([...picked,stock])}/></label>;
}

const pct=(n:number|null,digits:number)=>n===null||!Number.isFinite(n)?"—":(n>0?"+":n<0?"−":"")+Math.abs(n).toFixed(digits)+"%";
export const figures:{label:string;read:(s:CompareStock)=>number|null;show:(n:number|null)=>string;low?:boolean;neutral?:boolean}[]=[
 {label:"Sales growth",read:s=>s.growth===null?null:s.growth*100,show:n=>pct(n,0)},
 {label:"Price for $1 of profit (P/E)",read:s=>s.pe,show:n=>n===null?"—":n.toFixed(1),low:true},
 {label:"11 months before ranking month",read:s=>s.trend===null?null:s.trend*100,show:n=>pct(n,0)},
 {label:"Last day",read:s=>s.change,show:n=>pct(n,2),neutral:true}];
/** The best value in a row, or null when fewer than two are known or they tie. */
export function bestOf(values:readonly (number|null)[],low=false){
 const known=values.filter((v):v is number=>v!==null&&Number.isFinite(v));
 if(known.length<2)return null;
 const best=low?Math.min(...known):Math.max(...known);
 return known.filter(v=>v===best).length===1?best:null;
}

export function CompareTray(){
 const list=usePicked(),dialog=useRef<HTMLDialogElement>(null);
 if(!list.length)return null;
 return <>
  <div className="rk-tray" role="region" aria-label="Companies to compare"><ul>{list.map(s=><li key={s.symbol}><button type="button" onClick={()=>drop(s.symbol)} aria-label={"Remove "+s.name} title={"Remove "+s.name}><CompanyLogo symbol={s.symbol} size={32}/><span>{s.symbol}</span><i aria-hidden="true">×</i></button></li>)}</ul>
   <button type="button" className="d-btn" disabled={list.length<2} onClick={()=>dialog.current?.showModal()}>{list.length<2?"Tick one more":"Compare "+list.length}</button></div>
  <dialog ref={dialog} className="rk-compare" aria-labelledby="rk-compare-title" onClick={event=>{if(event.target===event.currentTarget)event.currentTarget.close();}}><div>
   <div className="d-between" style={{alignItems:"center"}}><h2 id="rk-compare-title" className="d-h2">Side by side</h2><button type="button" className="d-btn" data-soft onClick={()=>dialog.current?.close()}>Close</button></div>
   <div className="rk-compare-scroll"><table style={{"--n":list.length} as React.CSSProperties}><thead><tr><td/>{list.map(s=><th key={s.symbol} scope="col"><div data-kind={s.kind}><Link href={"/stocks/"+encodeURIComponent(s.symbol)} prefetch={false}>{s.name}</Link><small>{s.industry}</small><strong>{s.score}</strong><small>of 100, number {s.position}</small></div></th>)}</tr></thead>
    <tbody>{list[0].parts.map((part,i)=>{const best=bestOf(list.map(s=>s.parts[i].value));return <tr key={part.label}><th scope="row">{part.label}</th>{list.map(s=>{const v=s.parts[i].value;return <td key={s.symbol} data-best={v!==null&&v===best||undefined}><span className="rk-compare-bar"><i style={{width:(v??0)*100+"%",background:part.color}}/></span>{v===null?"—":Math.round(v*100)}</td>;})}</tr>;})}
     {figures.map(f=>{const best=f.neutral?null:bestOf(list.map(f.read),f.low);return <tr key={f.label}><th scope="row">{f.label}</th>{list.map(s=>{const v=f.read(s);return <td key={s.symbol} data-best={v!==null&&v===best||undefined}>{f.show(v)}</td>;})}</tr>;})}
     <tr><th scope="row">Last close</th>{list.map(s=><td key={s.symbol}>{s.price===null?"—":<CurrencyAmount value={s.price}/>}</td>)}</tr></tbody></table></div>
   <p className="d-note">The bars are ranks from 0 to 100 against other companies. A tick marks the best of these, not a reason to buy.</p>
   <button type="button" className="d-btn" data-soft onClick={()=>{dialog.current?.close();set(none);}}>Clear all</button></div>
  </dialog></>;
}
