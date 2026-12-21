import {renderToStaticMarkup} from "react-dom/server";
import {expect,it,vi} from "vitest";
const fixture=vi.hoisted(()=>[{day:"2026-12-20",rows:[
 {account:"Demo one",label:"AAA",shares:"0.12345678",valueCents:3500,appChangeBps:1000},
 {account:"Demo two",label:"BBB",shares:"0.004",valueCents:4200,appChangeBps:-500}
]}]);
vi.mock("react",async importOriginal=>{
 const react=await importOriginal<typeof import("react")>();
 return {...react,useSyncExternalStore:()=>JSON.stringify(fixture)};
});
vi.mock("./portfolio-currency",()=>({
 PortfolioCurrencyProvider:({children}:{children:React.ReactNode})=>children,
 usePortfolioCurrency:()=>({money:(cents:number)=>"$"+(cents/100).toFixed(2),currency:"USD",rate:null,select:()=>{}})
}));
vi.mock("./portfolio-delayed-prices",()=>({usePortfolioDelayedReading:()=>({result:{
  key:"AAA,BBB",now:Date.parse("2026-12-21T12:00:00Z"),phase:"ok",marks:{},recognized:["AAA","BBB"],
  completed:{session:"2026-12-18",source:"Alpaca SIP",adjustmentMethod:"split",changes:{AAA:-100}},
}})}));
import {PersonalHoldings} from "./personal-holdings";

it("shows the dated Daily change before Shares and keeps Overall change separate",()=>{
 const html=renderToStaticMarkup(<PersonalHoldings scope="fictional-test"/>);
 const headings=[...html.matchAll(/<thead>(.*?)<\/thead>/g)].map(m=>m[1]);
 expect(headings).toHaveLength(2);
 for(const h of headings)expect(h).toMatch(/>Holding<.*>Daily change<.*>Shares<.*>Overall change<.*>B\. value<.*>C\. value</);
 expect(html).toContain('title="0.12345678">0.12<');
 expect(html).toContain('title="0.004">&lt;0.01<');
 expect(html).toContain('aria-label="Demo two holdings" tabindex="0"');
 expect(html).not.toContain("Delayed market prices");
 expect(html).toMatch(/<summary aria-label="About heatmap prices and changes">i<\/summary>.*15 minutes/);
 expect(html).toContain('dateTime="2026-12-18"');
 expect(html).toContain('aria-label="-1% daily change"');
 expect(html).toContain('aria-label="Daily change unavailable"');
 expect(html).toContain(">+10%<");
 expect(html).toContain(">Portfolio Snowflake<");
 expect(html).not.toContain(">Why unavailable?<");
 expect(html).toContain("Checking coverage in Radar");
 expect(html).not.toMatch(/<polygon[^>]*class="[^"]*fill/);
});
