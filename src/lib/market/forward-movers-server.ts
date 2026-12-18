import {chooseMovers,activate,emptyMovers,type MoversState} from "./forward-movers";
import {FORWARD_SYMBOLS,type FBar} from "./forward-test";
import {ny} from "./forward-test-server";
import type {ArchiveBucket} from "../studio/score-archive-r2";

const KEY="forward-test/v1/movers.json";
export async function readMovers(bucket:ArchiveBucket):Promise<MoversState>{
 const object=await bucket.get(KEY);
 return object?JSON.parse(await object.text()) as MoversState:emptyMovers();
}
export const newYorkDate=(now:Date)=>{const p=ny(now);return p.year+"-"+p.month+"-"+p.day;};

/** `rank` (the day's biggest movers) is given only when picking. Safe to run twice: one pair per day, each stock once. */
export async function runMovers(bucket:ArchiveBucket,fetchBars:(start:string,symbols:string[])=>Promise<Record<string,FBar[]>>,now=new Date(),rank?:{symbol:string;price:number;percentChange:number}[]){
 const state=await readMovers(bucket),before=JSON.stringify(state),day=newYorkDate(now);
 let picked:string[]=[];
 if(rank&&!state.picks.some(p=>p.pickedOn===day)){
  const chosen=chooseMovers(rank,state,FORWARD_SYMBOLS);
  for(const c of chosen)state.picks.push({symbol:c.symbol,pickedOn:day,changePct:c.changePct});
  picked=chosen.map(c=>c.symbol);
 }
 if(state.picks.length){
  const symbols=[...new Set(state.picks.filter(p=>!p.skipped).map(p=>p.symbol))];
  if(symbols.length)activate(state,await fetchBars(new Date(now.getTime()-420*86_400_000).toISOString().slice(0,10),symbols),now.toISOString().slice(0,10));
 }
 const changed=before!==JSON.stringify(state);
 if(changed)await bucket.put(KEY,JSON.stringify(state),{httpMetadata:{contentType:"application/json"}});
 return {status:changed?"updated" as const:"unchanged" as const,picked,picks:state.picks.length};
}
