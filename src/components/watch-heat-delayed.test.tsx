import {expect,it,vi} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
vi.mock("next/link",()=>({default:({children,href,title}:{children:React.ReactNode;href:string;title?:string})=><a href={href} title={title}>{children}</a>}));
import {WatchHeat, GroupedWatchHeat, groupWatchHeat} from "./watch-heat";

it("marks a tile whose price came from the 15-minute delayed feed, and only that one",()=>{
 const html=renderToStaticMarkup(<WatchHeat stocks={[
  {symbol:"YANT",reason:null,quote:{changePercent:-6.8,feed:"delayed_sip",status:"current",session:"regular"}},
  {symbol:"MSFT",reason:null,quote:{changePercent:2.4,feed:"iex",status:"current",session:"regular"}},
  {symbol:"RGR",reason:null,quote:{changePercent:2.4,feed:"delayed_sip",status:"stale",session:"regular"}},
 ]}/>);
 expect(html.match(/15 min delayed/g)).toHaveLength(1);
 expect(html).toMatch(/title="YANT, [^"]*price delayed about 15 minutes"/);
 expect(html).not.toMatch(/title="MSFT[^"]*delayed/);
});

const mixed = [
 {symbol:"AAPL",group:"Technology",reason:null,quote:{changePercent:4,feed:"iex",status:"current",session:"regular",asOf:"2026-12-22T15:00:00Z"}},
 {symbol:"NVDA",group:"Technology",reason:null,quote:{changePercent:-6,feed:"delayed_sip",status:"current",session:"regular",asOf:"2026-12-22T14:45:00Z"}},
 {symbol:"MSFT",group:"Technology",reason:null},
 {symbol:"JPM",group:"Finance",reason:null,quote:{changePercent:0}},
 {symbol:"FICT",reason:null},
];
it("combines gains and losses in the same industry and only averages known moves",()=>{
 const groups=groupWatchHeat(mixed);
 const tech=groups.find(group=>group.kind==="tech")!;
 expect(tech.stocks.map(stock=>stock.symbol).sort()).toEqual(["AAPL","MSFT","NVDA"]);
 expect(tech.change).toBe(-1);
 expect(tech.priced).toBe(2);
 expect(groups.find(group=>group.kind==="money")?.change).toBe(0);
 expect(groups.find(group=>group.kind==="rest")?.change).toBeNull();
 expect(groups.flatMap(group=>group.stocks).length).toBe(mixed.length);
});
it("renders all saved tickers once in one map, including flat and unpriced stocks",()=>{
 const html=renderToStaticMarkup(<GroupedWatchHeat stocks={mixed}/>);
 for(const stock of mixed) expect(html.match(new RegExp('href="/stocks/'+stock.symbol+'"',"g"))).toHaveLength(1);
 expect(html).toContain("Technology");
 expect(html).toContain("Finance");
 expect(html).toContain("Other");
 expect(html).toContain("2/3");
 expect(html).toContain("0/1");
 expect(html).toContain("Price change unavailable");
 expect(html).toContain("equal-weight");
 expect(html).toContain("15 min delayed");
 expect(html).toContain("+4.00%");
 expect(html).toContain("−6.00%");
 expect(html).toContain("0.00%");
});
it("keeps tiles readable when one move dominates and doesn't imply market capitalization",()=>{
 const groups=groupWatchHeat([{symbol:"AAPL",reason:null,quote:{changePercent:1000}},{symbol:"JPM",reason:null,quote:{changePercent:0}},{symbol:"FICT",reason:null}]);
 const weights=groups.map(g=>g.weight);
 expect(Math.max(...weights)/Math.min(...weights)).toBeLessThanOrEqual(4);
 expect(renderToStaticMarkup(<GroupedWatchHeat stocks={[]}/>)).not.toContain("NaN");
});
