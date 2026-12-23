import {readFileSync} from "node:fs";
import {expect,it} from "vitest";
it("hosts a central native modal with normal, volatile and cancel choices",()=>{
 const layout=readFileSync("src/app/layout.tsx","utf8");
 expect(layout).toContain("<WatchlistChooser");
 const src=readFileSync("src/components/watchlist-chooser.tsx","utf8");
 expect(src).toContain("showModal()");
 expect(src).toContain("Normal");expect(src).toContain("Volatile");expect(src).toContain("Cancel");
});
