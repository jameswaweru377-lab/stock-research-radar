import {expect,it,vi} from "vitest";
import {jobState,readBeat,recordBeat} from "./job-heartbeat";
const now=new Date("2026-12-21T14:00:00Z");
const at=(min:number)=>new Date(now.valueOf()-min*60000).toISOString();
it("online when it ran on time, problem when the last run failed, waiting when stale or never run",()=>{
 expect(jobState("alerts",{at:at(10),ok:true},now)).toBe("online");
 expect(jobState("alerts",{at:at(31),ok:true},now)).toBe("waiting");
 expect(jobState("alerts",null,now)).toBe("waiting");
 expect(jobState("alerts",{at:at(1),ok:false},now)).toBe("problem");
 expect(jobState("screen",{at:at(5),ok:true},now,false)).toBe("off");
});
it("writes one object per job and reads it back, ignoring bad data",async()=>{
 const store=new Map<string,string>();
 const bucket={put:async(k:string,v:string)=>{store.set(k,v);},get:async(k:string)=>store.has(k)?{text:async()=>store.get(k)!}:null};
 await recordBeat(bucket,"paper",true,now);
 expect(await readBeat(bucket,"paper")).toEqual({at:now.toISOString(),ok:true});
 store.set("status/jobs/scores.json","{not json");
 expect(await readBeat(bucket,"scores")).toBeNull();
 await expect(recordBeat({put:vi.fn().mockRejectedValue(new Error("x"))},"paper",true)).resolves.toBeUndefined();
});
