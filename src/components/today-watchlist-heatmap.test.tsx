import {renderToStaticMarkup} from "react-dom/server";
import {expect,it,vi} from "vitest";
import {TodayWatchlist} from "./overview-reference";
const fixtures=vi.hoisted(()=>{
 const positives=Array.from({length:8},(_,i)=>"UP"+i),negatives=Array.from({length:8},(_,i)=>"DOWN"+i);
 const symbols=[...positives,...negatives,"FLAT","MISSING","STALE"];
 const at="2026-12-21T15:59:00Z";
 const quote=(changePercent:number)=>({changePercent,asOf:at,previousCloseAsOf:"2026-12-18T05:00:00Z",status:"current",session:"regular",feed:"iex"});
 const quotes=Object.fromEntries([...positives.map((s,i)=>[s,quote(i+1)]),...negatives.map((s,i)=>[s,quote(-(i+1))]),["FLAT",quote(0)],["STALE",{...quote(99),asOf:"2026-12-18T15:59:00Z"}],["UNSAVED",quote(100)]]);
 return {symbols,quotes,checkedAt:Date.parse("2026-12-21T16:00:00Z")};
});
vi.mock("next/navigation",()=>({useRouter:()=>({push:vi.fn()})}));
vi.mock("../lib/use-watchlist",()=>({useWatchlist:()=>fixtures.symbols,useWatchlistStatus:()=>"ready"}));
vi.mock("./use-session-quotes",()=>({useSessionQuoteReading:()=>({quotes:fixtures.quotes,checkedAt:fixtures.checkedAt})}));
vi.mock("./use-display-quotes",()=>({useDisplayQuoteReading:()=>({companies:{},quotes:{}})}));
vi.mock("./use-company-names",()=>({useCompanyNames:()=>Object.fromEntries(fixtures.symbols.map(symbol=>[symbol,{name:symbol,sector:symbol.startsWith("UP")?"Technology":"Finance"}]))}));
vi.mock("./use-closes",()=>({useCloses:()=>({})}));
vi.mock("./use-why-scan",()=>({useWhyScan:()=>({}),newsLine:()=>null}));
it("uses the same grouped heatmap without changing today's six-per-side selection",()=>{
 const html=renderToStaticMarkup(<TodayWatchlist/>);
 expect(html).toContain("Up to six biggest gains and six biggest losses");
 expect(html.match(/href="\/stocks\//g)).toHaveLength(12);
 for(const s of ["UP2","UP7","DOWN2","DOWN7"])expect(html).toContain('href="/stocks/'+s+'"');
 for(const s of ["UP0","UP1","DOWN0","DOWN1","FLAT","MISSING","STALE","UNSAVED"])expect(html).not.toContain('href="/stocks/'+s+'"');
 expect(html).toContain("Technology");expect(html).toContain("Finance");
 expect(html).not.toContain("Lost most");expect(html).not.toContain("Gained most");
});
