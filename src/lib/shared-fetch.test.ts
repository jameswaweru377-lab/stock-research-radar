import {afterEach,expect,it,vi} from "vitest";
import {sharedFetch} from "./shared-fetch";
afterEach(()=>vi.unstubAllGlobals());
it("sends one request for two askers, and each can read the answer",async()=>{
 const fetcher=vi.fn(async()=>Response.json({a:1}));vi.stubGlobal("fetch",fetcher);
 const [x,y]=await Promise.all([sharedFetch("/api/x"),sharedFetch("/api/x")]);
 expect(await x.json()).toEqual({a:1});expect(await y.json()).toEqual({a:1});expect(fetcher).toHaveBeenCalledTimes(1);
 await sharedFetch("/api/x");expect(fetcher).toHaveBeenCalledTimes(2);
});
it("one asker leaving does not cancel the other",async()=>{
 vi.stubGlobal("fetch",vi.fn(async()=>Response.json({a:2})));
 const gone=new AbortController();
 const first=sharedFetch("/api/y",{signal:gone.signal}),second=sharedFetch("/api/y");
 gone.abort();
 await expect(first).rejects.toThrow();
 expect(await (await second).json()).toEqual({a:2});
});
