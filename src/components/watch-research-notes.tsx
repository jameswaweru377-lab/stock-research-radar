"use client";
import {useState,useSyncExternalStore} from "react";
import {useWatchlistAccount} from "@/lib/use-watchlist";
import {parseResearchNotes,researchNoteKey,researchNoteLimit,saveResearchNote} from "@/lib/watch-research-notes";

const signal="radar-research-notes";
const subscribe=(callback:()=>void)=>{
 window.addEventListener(signal,callback);window.addEventListener("storage",callback);
 return()=>{window.removeEventListener(signal,callback);window.removeEventListener("storage",callback);};
};
const read=(id:string|null)=>{
 if(!id)return "{}";
 try{return localStorage.getItem(researchNoteKey(id))??"{}";}catch{return "{}";}
};
export function useResearchNotes(){
 const id=useWatchlistAccount();
 const raw=useSyncExternalStore(subscribe,()=>read(id),()=>"{}");
 return {id,notes:parseResearchNotes(raw)};
}
export function WatchResearchNotes({symbols,initialSymbol}:{symbols:string[];initialSymbol?:string}){
 const {id,notes}=useResearchNotes();
 const [picked,setPicked]=useState(initialSymbol??"");
 const [message,setMessage]=useState("");
 const symbol=symbols.includes(picked)?picked:symbols[0];
 if(!id||!symbol)return null;
 const note=notes[symbol];
 return <section className="d-col" id="research-notes" aria-labelledby="watch-research-title">
  <h2 className="d-h2" id="watch-research-title">Research notes</h2>
  <p className="d-note">Remember why you are watching a company. Notes stay in this browser and do not sync.</p>
  <label>Saved company <select className="control" value={symbol} onChange={e=>{setPicked(e.target.value);setMessage("");}}>{symbols.map(s=><option key={s}>{s}</option>)}</select></label>
  <form key={id+":"+symbol} className="d-col" onSubmit={e=>{
   e.preventDefault();
   const data=new FormData(e.currentTarget);
   const next=saveResearchNote(parseResearchNotes(read(id)),symbol,{why:String(data.get("why")??""),reconsider:String(data.get("reconsider")??""),reviewOn:String(data.get("reviewOn")??"")});
   if(!next){setMessage("Could not save. Check the date and note length.");return;}
   try{localStorage.setItem(researchNoteKey(id),JSON.stringify(next));window.dispatchEvent(new Event(signal));setMessage(next[symbol]?"Note saved.":"Note cleared.");}
   catch{setMessage("This browser could not save the note.");}
  }}>
   <label className="d-col">Why I’m watching<textarea className="control" name="why" rows={2} maxLength={researchNoteLimit} defaultValue={note?.why}/></label>
   <label className="d-col">What would change my mind<textarea className="control" name="reconsider" rows={2} maxLength={researchNoteLimit} defaultValue={note?.reconsider}/></label>
   <label>Review on <input className="control" type="date" name="reviewOn" defaultValue={note?.reviewOn}/></label>
   <div className="d-row"><button className="d-btn" type="submit">Save note</button><span role="status">{message}</span></div>
  </form>
 </section>;
}
