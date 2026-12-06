import {expect,it,vi} from "vitest";
import {cachedMapValue} from "./chart-map-cache.server";
it("coalesces concurrent single-symbol history reads and isolates the adjustment",async()=>{
 const read=vi.fn(async()=>({baseline:[42]}));
 await Promise.all([cachedMapValue(["test","NVDA","split"],60,read),cachedMapValue(["test","NVDA","split"],60,read)]);
 expect(read).toHaveBeenCalledTimes(1);
 await cachedMapValue(["test","NVDA","raw"],60,read);expect(read).toHaveBeenCalledTimes(2);
});
it("does not cache rejected history reads",async()=>{
 const read=vi.fn().mockRejectedValueOnce(Error("unavailable")).mockResolvedValueOnce(1);
 await expect(cachedMapValue(["test","rejection"],60,read)).rejects.toThrow("unavailable");
 await expect(cachedMapValue(["test","rejection"],60,read)).resolves.toBe(1);
});
