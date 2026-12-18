import {renderToStaticMarkup} from "react-dom/server";
import {expect,it,vi} from "vitest";
vi.mock("next/link",()=>({default:({children}:{children:unknown})=><a>{children as never}</a>}));
vi.mock("./watchlist-button",()=>({WatchlistButton:()=>null}));
import {CheapStocks} from "./cheap-stocks";
it("lists cheap stocks with distance from the low, a near-low note, and no buy language",()=>{
 const html=renderToStaticMarkup(<CheapStocks file={{version:1,session:"2026-12-18",generatedAt:"",evaluated:3000,rows:[{symbol:"LOW",name:"Low Co",price:1.25,change1d:-4.2,yearLow:1.2,yearHigh:5,fromLow:.04,fromHigh:-.75,dollarVolume:2e6,nearLow:true}]}}/>);
 expect(html).toContain("LOW");expect(html).toContain("$1.25");expect(html).toContain("Near its 1-year low");expect(html).toContain("+4.0%");expect(html).toContain("−75.0%");
 expect(html).toContain("not a signal to buy");expect(html.toLowerCase()).not.toContain("buy now");
 expect(renderToStaticMarkup(<CheapStocks file={null}/>)).toContain("being prepared");
});
