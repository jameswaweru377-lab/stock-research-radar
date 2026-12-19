import {expect,it} from "vitest";
import {readLatest,saveLatest,savedIsFresh} from "./studio-latest";
import type {StudioSnapshot} from "./types";

it("saves, reads back and ages the latest snapshot",async()=>{
 const store=new Map<string,string>();
 const bucket={get:async(k:string)=>store.has(k)?{text:async()=>store.get(k)!}:null,put:async(k:string,v:string|Uint8Array)=>{store.set(k,String(v));}};
 expect(await readLatest(bucket)).toBeNull();
 const snap={generatedAt:"2026-12-19T06:00:00.000Z",companies:[]} as unknown as StudioSnapshot;
 await saveLatest(bucket,snap);
 expect((await readLatest(bucket))?.generatedAt).toBe(snap.generatedAt);
 expect(savedIsFresh(snap,Date.parse("2026-12-19T06:14:00Z"))).toBe(true);
 expect(savedIsFresh(snap,Date.parse("2026-12-19T06:16:00Z"))).toBe(false);
 store.set("research/studio-latest.json","{\"generatedAt\":\"nope\"}");
 expect(await readLatest(bucket)).toBeNull();
});
