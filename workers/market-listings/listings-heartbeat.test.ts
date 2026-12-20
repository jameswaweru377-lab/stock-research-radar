import {expect,it,vi} from "vitest";
import {recordListingsStatus} from "./listings-heartbeat";
import type {SnapshotBucket} from "./store";
const now=new Date("2026-12-20T14:00:00Z");
const mocks=vi.hoisted(()=>({complete:vi.fn(),catalog:vi.fn()}));
vi.mock("./momentum",()=>({momentumPublishedForSession:mocks.complete}));
vi.mock("./store",()=>({readHead:mocks.catalog}));
const setup=()=>{
 const put=vi.fn<SnapshotBucket["put"]>(async(_key,b,opts)=>({etag:"new",size:b.length,customMetadata:opts.customMetadata}));
 const bucket:SnapshotBucket={head:async()=>null,get:async()=>null,put};
 return {bucket,put};
};
it("marks the listings heartbeat healthy only when Friday's catalog and lists both exist",async()=>{
 const {bucket,put}=setup();
 mocks.catalog.mockResolvedValue({customMetadata:{session:"2026-12-18"}});
 mocks.complete.mockResolvedValue(true);
 await recordListingsStatus(bucket,now,true);
 expect(mocks.complete).toHaveBeenLastCalledWith(bucket,"2026-12-18");
 const [key,bytes]=put.mock.calls[0];
 expect(key).toBe("status/jobs/listings.json");
 expect(JSON.parse(new TextDecoder().decode(bytes))).toEqual({at:now.toISOString(),ok:true});
});
it("records a problem when a required sibling is missing or refresh crashed",async()=>{
 const {bucket,put}=setup();
 mocks.catalog.mockResolvedValue({customMetadata:{session:"2026-12-18"}});
 mocks.complete.mockResolvedValue(false);
 await recordListingsStatus(bucket,now,true);
 await recordListingsStatus(bucket,now,false);
 expect(put.mock.calls.map(([,b])=>JSON.parse(new TextDecoder().decode(b)).ok)).toEqual([false,false]);
});
it("records a problem when the catalog is stale, even when the worker returned normally",async()=>{
 const {bucket,put}=setup();
 mocks.catalog.mockResolvedValue({customMetadata:{session:"2026-12-17"}});
 mocks.complete.mockResolvedValue(true);
 await recordListingsStatus(bucket,now,true);
 expect(JSON.parse(new TextDecoder().decode(put.mock.calls[0][1])).ok).toBe(false);
});
