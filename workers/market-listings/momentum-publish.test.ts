import {beforeEach,expect,it,vi} from "vitest";
import type {SnapshotBucket} from "./store";
import {buildMomentum} from "./momentum";
import {readRegularCatalog} from "./store";
vi.mock("./store",()=>({readRegularCatalog:vi.fn()}));
vi.mock("./ewom",()=>({readEwom:vi.fn(async()=>null)}));
const now=new Date("2026-12-18T22:00:00Z"),session="2026-12-18";
const env={ALPACA_API_KEY:"test",ALPACA_API_SECRET:"test"};
const provider=vi.fn(async()=>Response.json({bars:{}}));
beforeEach(()=>{vi.clearAllMocks();vi.mocked(readRegularCatalog).mockResolvedValue({session,rows:[]} as Awaited<ReturnType<typeof readRegularCatalog>>);});
function fixture(failedKey?:string, conditional=false){
 type Head=NonNullable<Awaited<ReturnType<SnapshotBucket["head"]>>>;
 const data=new Map<string,Head>();
 const writes:string[]=[];
 let rejected=false;
 const bucket:SnapshotBucket={
  head:async key=>data.get(key)??null,
  get:async()=>null,
  put:async(key,body,options)=>{
   writes.push(key);
   if(key===failedKey&&!rejected){
    rejected=true;
    if(conditional)return null;
    throw Error("Injected failed write");
   }
   const head={size:body.length,etag:String(writes.length),customMetadata:options.customMetadata};
   data.set(key,head);return head;
  },
 };
 return {bucket,data,writes};
}
it.each([false,true])("does not publish latest before required writes succeed (conditional miss: %s)",async conditional=>{
 const {bucket,data,writes}=fixture("momentum/strong-set.json",conditional);
 await expect(buildMomentum(env,bucket,now,provider)).rejects.toThrow();
 expect(data.get("momentum/latest.json")).toBeUndefined();
 expect(await buildMomentum(env,bucket,now,provider)).not.toBeNull();
 expect(writes.at(-1)).toBe("momentum/latest.json");
 expect(await buildMomentum(env,bucket,now,provider)).toBeNull();
});
it("repairs a legacy current latest marker with a missing sibling",async()=>{
 const {bucket,data,writes}=fixture();
 data.set("momentum/latest.json",{etag:"old",size:1,customMetadata:{session,builtAt:now.toISOString(),quality:"0"}});
 expect(await buildMomentum(env,bucket,now,provider)).not.toBeNull();
 expect(writes.at(-1)).toBe("momentum/latest.json");
});
