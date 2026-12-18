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
