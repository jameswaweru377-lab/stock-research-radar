import {expect,it,vi} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
vi.mock("next/link",()=>({default:({children,href,title}:{children:React.ReactNode;href:string;title?:string})=><a href={href} title={title}>{children}</a>}));
import {WatchHeat} from "./watch-heat";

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
