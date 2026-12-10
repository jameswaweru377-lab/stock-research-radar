import {afterEach,beforeEach,expect,it,vi} from "vitest";
import {memoryCache} from "./memory-cache";
beforeEach(()=>{vi.useFakeTimers();});
afterEach(()=>{vi.useRealTimers();});
it("reuses a result for the same arguments until it expires",async()=>{
 const load=vi.fn(async(a:string)=>a+"!"),cached=memoryCache(load,60);
 expect(await cached("x")).toBe("x!");expect(await cached("x")).toBe("x!");
 expect(load).toHaveBeenCalledTimes(1);
 await cached("y");expect(load).toHaveBeenCalledTimes(2);
 vi.advanceTimersByTime(60_000);await cached("x");expect(load).toHaveBeenCalledTimes(3);
});
it("does not keep failures",async()=>{
 const load=vi.fn().mockRejectedValueOnce(Error("timeout")).mockResolvedValue("ok"),cached=memoryCache(load,60);
 await expect(cached()).rejects.toThrow("timeout");expect(await cached()).toBe("ok");
});
it("stays bounded by dropping the oldest entry",async()=>{
 const load=vi.fn(async(n:number)=>n),cached=memoryCache(load,60,2);
 await cached(1);await cached(2);await cached(3);await cached(3);expect(load).toHaveBeenCalledTimes(3);
 await cached(1);expect(load).toHaveBeenCalledTimes(4);
});
