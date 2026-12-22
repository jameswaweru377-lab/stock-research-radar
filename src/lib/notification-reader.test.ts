import {describe,expect,it,vi} from "vitest";
import {createNotificationReader} from "./notification-reader";
const reading=(unread:number)=>Response.json({rows:[],unread});
function deferred(){let resolve!:(r:Response)=>void;const promise=new Promise<Response>(r=>{resolve=r;});return {promise,resolve};}
describe("notification request sharing",()=>{
 it("coalesces overlapping page reads without caching completed private responses",async()=>{
  const fetcher=vi.fn(async()=>reading(2)),reader=createNotificationReader(fetcher);
  expect(await Promise.all([reader.read(0),reader.read(0)])).toEqual([{rows:[],unread:2},{rows:[],unread:2}]);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await reader.read(0);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher).toHaveBeenCalledWith("/api/account/notifications?page=0",expect.objectContaining({cache:"no-store",credentials:"same-origin"}));
 });
 it("keeps different inbox pages isolated",async()=>{
  const fetcher=vi.fn(async()=>reading(3)),reader=createNotificationReader(fetcher);
  await Promise.all([reader.read(0),reader.read(1)]);
  expect(fetcher).toHaveBeenCalledTimes(2);
 });
 it("keeps older and unread requests on the same page isolated",async()=>{
  const fetcher=vi.fn(async()=>reading(2)),reader=createNotificationReader(fetcher);
  await Promise.all([reader.read(0),reader.read(0,"older"),reader.read(0,"older")]);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher).toHaveBeenCalledWith("/api/account/notifications?page=0&view=older",expect.anything());
 });
 it("starts a fresh read after a mutation and does not let an older response clear it",async()=>{
  const a=deferred(),b=deferred();
  const fetcher=vi.fn().mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise);
  const reader=createNotificationReader(fetcher);
  const old=reader.read(0);
  reader.invalidate();
  const fresh=reader.read(0);
  a.resolve(reading(3));expect(await old).toMatchObject({unread:3});
  const concurrent=reader.read(0);
  expect(fetcher).toHaveBeenCalledTimes(2);
  b.resolve(reading(0));expect(await fresh).toMatchObject({unread:0});
  expect(await concurrent).toMatchObject({unread:0});
 });
 it("does not retain errors or expose a usable response for unauthorized reads",async()=>{
  const fetcher=vi.fn().mockResolvedValueOnce(new Response(null,{status:401})).mockResolvedValueOnce(reading(1));
  const reader=createNotificationReader(fetcher);
  expect(await reader.read(0)).toBeNull();
  expect(await reader.read(0)).toMatchObject({unread:1});
 });
});
