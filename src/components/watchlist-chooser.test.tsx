import {readFileSync} from "node:fs";
import {expect,it} from "vitest";
it("hosts a central native modal with normal, volatile and cancel choices",()=>{
 const layout=readFileSync("src/app/layout.tsx","utf8");
 expect(layout).toContain("<WatchlistChooser");
 const src=readFileSync("src/components/watchlist-chooser.tsx","utf8");
 expect(src).toContain("showModal()");
 expect(src).toContain("Normal");expect(src).toContain("Volatile");expect(src).toContain("Cancel");
});

it("distinguishes the current list visually and uses the theme tokens",()=>{
 const src=readFileSync("src/components/watchlist-chooser.tsx","utf8");
 const css=readFileSync("src/components/watchlist-chooser.module.css","utf8");
 expect(src).toContain('data-current={request.current==="normal"||undefined}');
 expect(src).toContain('data-current={request.current==="volatile"||undefined}');
 expect(src).toContain('aria-label="Close watchlist chooser"');
 expect(css).toContain("var(--accent)");
 expect(css).toContain("[data-current]");
 expect(css).toContain("prefers-reduced-motion");
});
