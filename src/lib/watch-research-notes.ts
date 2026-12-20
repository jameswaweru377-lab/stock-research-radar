import {isResearchDate} from "./research-workflow";
export const researchNoteLimit=350;
export type ResearchNote={why:string;reconsider:string;reviewOn:string};
export type ResearchNotes=Record<string,ResearchNote>;
export const researchNoteKey=(id:string)=>"radar.research-notes.v1:"+encodeURIComponent(id);
const ticker=(s:string)=>/^[A-Z][A-Z0-9.\-]{0,14}$/.test(s);
const valid=(v:unknown):v is ResearchNote=>{
 if(!v||typeof v!=="object")return false;
 const n=v as ResearchNote;
 return typeof n.why==="string"&&n.why.length<=researchNoteLimit&&typeof n.reconsider==="string"&&n.reconsider.length<=researchNoteLimit&&typeof n.reviewOn==="string"&&(!n.reviewOn||isResearchDate(n.reviewOn));
};
export function parseResearchNotes(raw:string):ResearchNotes{
 if(raw.length>500000)return {};
 try{
  const value=JSON.parse(raw);
  if(!value||typeof value!=="object"||Array.isArray(value))return {};
  return Object.fromEntries(Object.entries(value).filter(([s,n])=>ticker(s)&&valid(n)).slice(0,100)) as ResearchNotes;
 }catch{return {};}
}
export function saveResearchNote(notes:ResearchNotes,symbol:string,input:ResearchNote):ResearchNotes|null{
 const s=symbol.toUpperCase();
 if(!ticker(s)||!valid(input))return null;
 const n={why:input.why.trim(),reconsider:input.reconsider.trim(),reviewOn:input.reviewOn};
 const next={...notes};
 if(!n.why&&!n.reconsider&&!n.reviewOn){delete next[s];return next;}
 if(!Object.hasOwn(next,s)&&Object.keys(next).length>=100)return null;
 next[s]=n;
 return next;
}
export function dueResearchNotes(notes:ResearchNotes,symbols:readonly string[],today:string){
 if(!isResearchDate(today))return [];
 const saved=new Set(symbols);
 return Object.entries(notes).filter(([s,n])=>saved.has(s)&&n.reviewOn&&n.reviewOn<=today)
  .sort(([a,x],[b,y])=>x.reviewOn.localeCompare(y.reviewOn)||a.localeCompare(b)).map(([symbol,n])=>({symbol,...n}));
}
