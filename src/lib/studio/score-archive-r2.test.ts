import {expect,it,vi} from "vitest";
const {capture,validate}=vi.hoisted(()=>({capture:vi.fn(),validate:vi.fn((v:unknown)=>v&&typeof v==="object"&&"session" in v?v:null)}));
vi.mock("@opennextjs/cloudflare",()=>({getCloudflareContext:()=>{throw Error("not cloudflare")}}));
vi.mock("./score-validation",()=>({captureScoreArchive:capture,validateScoreArchive:validate,DURABLE_SCORE_ARCHIVE_RETAINED_SESSIONS:220}));
import {saveScoreDay,readScoreDays,archiveBucket,type ArchiveBucket} from "./score-archive-r2";
import type {StudioSnapshot} from "./types";

function bucket(){
 const store=new Map<string,string|Uint8Array>();
 const b:ArchiveBucket={head:async k=>store.has(k)?{}:null,get:async k=>store.has(k)?{text:async()=>String(store.get(k))}:null,put:async(k,v)=>{store.set(k,v)},list:async({prefix})=>({objects:[...store.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key})),truncated:false})};
 return {b,store};
}
const snap={} as StudioSnapshot;

it("saves the day's scores and inputs once, and never overwrites a saved day",async()=>{
 const {b,store}=bucket();
 capture.mockReturnValue({session:"2026-12-17",rubric:"durable-v2.2"});
 expect(await saveScoreDay(b,snap)).toBe("2026-12-17");
 expect([...store.keys()].sort()).toEqual(["research/score-archive/durable-v2.2/2026-12-17.json","research/snapshot-inputs/2026-12-17.json.gz"]);
 expect(await saveScoreDay(b,snap)).toBeNull();
});
it("saves nothing when the snapshot is not eligible",async()=>{
 const {b,store}=bucket();capture.mockReturnValue(null);
 expect(await saveScoreDay(b,snap)).toBeNull();expect(store.size).toBe(0);
});
it("reads saved days in order and skips invalid ones",async()=>{
 const {b,store}=bucket();
 store.set("research/score-archive/durable-v2.2/2026-12-17.json",JSON.stringify({session:"2026-12-17"}));
 store.set("research/score-archive/durable-v2.2/2026-12-16.json",JSON.stringify({session:"2026-12-16"}));
 store.set("research/score-archive/durable-v2.2/2026-12-15.json","[]");
 const read=await readScoreDays(b);
 expect(read.status).toBe("stored");expect(read.records.map(r=>r.session)).toEqual(["2026-12-16","2026-12-17"]);
 expect((await readScoreDays(bucket().b)).status).toBe("empty");
});
it("has no bucket outside Cloudflare",()=>{expect(archiveBucket()).toBeUndefined();});

const archiveKey=(session:string)=>"research/score-archive/durable-v2.2/"+session+".json";
it("keeps 220 newest sessions in chronological order, with at most four reads in flight",async()=>{
 const {b,store}=bucket();
 const days=Array.from({length:225},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
 const keys=days.map(archiveKey);
 for(const [i,key] of keys.entries())store.set(key,JSON.stringify({session:days[i]}));
 b.list=vi.fn(async({cursor})=>cursor?{objects:keys.slice(100).reverse().map(key=>({key})),truncated:false}:{objects:keys.slice(0,100).reverse().map(key=>({key})),truncated:true,cursor:"page-2"});
 const get=b.get;let active=0,peak=0;
 b.get=vi.fn(async key=>{
  active++;peak=Math.max(peak,active);
  try{await new Promise(resolve=>setTimeout(resolve,Number(key.slice(-7,-5))%3));return await get(key);}
  finally{active--;}
 });
 const result=await readScoreDays(b);
 expect(result.status).toBe("stored");expect(result.records.map(r=>r.session)).toEqual(days.slice(-220));
 expect(b.get).toHaveBeenCalledTimes(220);expect(b.list).toHaveBeenCalledTimes(2);
 expect(peak).toBe(4);expect(active).toBe(0);
});
it("keeps archive failure all-or-nothing and waits for outstanding reads",async()=>{
 const {b,store}=bucket();
 for(const day of ["2026-12-15","2026-12-16","2026-12-17"])store.set(archiveKey(day),JSON.stringify({session:day}));
 const get=b.get;let active=0;
 b.get=async key=>{
  active++;
  try{if(key===archiveKey("2026-12-15"))throw Error("R2 temporarily unavailable");await new Promise(resolve=>setTimeout(resolve,2));return await get(key);}
  finally{active--;}
 };
 expect(await readScoreDays(b)).toEqual({status:"unavailable",records:[]});
 expect(active).toBe(0);
});
it("fails safely for a truncated listing without a progressing cursor",async()=>{
 const {b}=bucket();
 b.list=vi.fn(async()=>({objects:[],truncated:true,cursor:"repeated"}));
 expect(await readScoreDays(b)).toEqual({status:"unavailable",records:[]});
 expect(b.list).toHaveBeenCalledTimes(2);
});
it("skips missing objects, but rejects malformed JSON as before",async()=>{
 const {b,store}=bucket();
 const first=archiveKey("2026-12-16"),second=archiveKey("2026-12-17");
 store.set(second,JSON.stringify({session:"2026-12-17"}));
 b.list=async()=>({objects:[{key:first},{key:second}],truncated:false});
 expect((await readScoreDays(b)).records.map(r=>r.session)).toEqual(["2026-12-17"]);
 store.set(first,"{");
 expect(await readScoreDays(b)).toEqual({status:"unavailable",records:[]});
});
