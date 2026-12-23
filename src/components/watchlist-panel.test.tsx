import {readFileSync} from "node:fs";
import {renderToStaticMarkup} from "react-dom/server";
import {expect,it,vi} from "vitest";
import {WatchlistPanel} from "./watchlist-panel";

vi.mock("../lib/use-watchlist",()=>({useWatchlist:()=>["AAPL","NVDA"],useVolatileWatchlist:()=>["NVDA"],useWatchlistStatus:()=>"ready",useWatchlistAccount:()=>"test-account"}));
vi.mock("./use-session-quotes",()=>({useSessionQuoteReading:()=>({quotes:{},checkedAt:Date.parse("2026-12-22T15:00:00Z")})}));
vi.mock("./use-display-quotes",()=>({useDisplayQuoteReading:()=>({companies:{},quotes:{}})}));
vi.mock("./use-closes",()=>({useCloses:()=>({})}));
vi.mock("./use-why-scan",()=>({useWhyScan:()=>({}),newsLine:()=>null}));

it("keeps saved stocks, alerts and industry breakdown without the notes form",()=>{
 const html=renderToStaticMarkup(<WatchlistPanel stocks={[]}/>);
 expect(html).toContain("Your saved stocks");
 expect(html).toContain('href="/stocks/AAPL"');
 expect(html).toContain("Your alerts");
 expect(html).toContain("Are you spread out?");
 expect(html).not.toContain("Research notes");
 expect(html).not.toContain("Save note");
});

it("does not send Today readers to the removed notes section",()=>{
 const source=readFileSync("src/components/overview-reference.tsx","utf8");
 expect(source).not.toContain("#research-notes");
 expect(source).not.toContain("dueResearchNotes(");
 expect(source).toContain("Needs a look");
});

it("shows distinct heatmaps with volatile below alerts and no duplicate stocks",()=>{
 const html=renderToStaticMarkup(<WatchlistPanel stocks={[]}/>);
 const normal=html.indexOf('aria-label="Watchlist performance heatmap"'),alerts=html.indexOf('id="watch-alerts"'),volatile=html.indexOf('aria-label="Volatile watchlist performance heatmap"');
 expect(normal).toBeGreaterThan(-1);expect(alerts).toBeGreaterThan(normal);expect(volatile).toBeGreaterThan(alerts);
 expect(html.slice(normal,alerts)).toContain('href="/stocks/AAPL"');
 expect(html.slice(normal,alerts)).not.toContain('href="/stocks/NVDA"');
 expect(html.slice(volatile)).toContain('href="/stocks/NVDA"');
 expect(html.slice(volatile)).not.toContain('href="/stocks/AAPL"');
});
