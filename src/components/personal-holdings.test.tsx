import {renderToStaticMarkup} from "react-dom/server";
import {expect,it,vi} from "vitest";
const savedRemoval=vi.hoisted(()=>({value:null as string|null}));
const fixture=vi.hoisted(()=>[{day:"2026-12-20",rows:[
 {account:"Demo one",label:"AAA",shares:"0.12345678",valueCents:3500,appChangeBps:1000},
 {account:"Demo two",label:"BBB",shares:"0.004",valueCents:4200,appChangeBps:-500}
]}]);
vi.mock("react",async importOriginal=>{
 const react=await importOriginal<typeof import("react")>();
 return {...react,useSyncExternalStore:(_subscribe:unknown,_get:unknown,getServer:()=>unknown)=>getServer()===null ? savedRemoval.value : JSON.stringify(fixture)};
});
vi.mock("./portfolio-currency",()=>({
 PortfolioCurrencyProvider:({children}:{children:React.ReactNode})=>children,
 usePortfolioCurrency:()=>({money:(cents:number,signed?:boolean)=>(signed&&cents>0?"+":cents<0?"-":"")+"$"+(Math.abs(cents)/100).toFixed(2),currency:"USD",rate:null,select:()=>{}})
}));
const market = vi.hoisted(() => ({ live: false, price: 12, retain: false, closed: false }));
vi.mock("./portfolio-delayed-prices",()=>({usePortfolioDelayedReading:()=>({result:{
  key:"AAA,BBB",now:Date.parse(market.live ? "2026-12-21T14:52:00Z" : "2026-12-21T12:00:00Z"),phase:"ok",marks:market.live ? { AAA: { price: market.price, previousClose: 10, dayChangeBps: (market.price - 10) * 1000, asOf: "2026-12-21T14:34:00Z" } } : {},recognized:["AAA","BBB"],
  completed:{session:"2026-12-18",source:"Alpaca SIP",adjustmentMethod:"split",changes:{AAA:-100},...(market.closed?{closes:{AAA:{close:10,previousClose:11}}}:{})},
  rowQuotes:market.retain ? {key:'["Demo two","BBB",0.004]',session:"2026-12-21",marks:{BBB:{price:80,asOf:"2026-12-21T14:31:00Z"}}} : undefined,
  sessionMoves:market.retain ? {key:"AAA,BBB",session:"2026-12-21",moves:{BBB:{dayChangeBps:-75,asOf:"2026-12-21T14:31:00Z"}}} : undefined,
}})}));
import {PersonalHoldings} from "./personal-holdings";

it("shows the dated Daily change before Shares and keeps Overall change separate",()=>{
 const html=renderToStaticMarkup(<PersonalHoldings scope="fictional-test"/>);
 const headings=[...html.matchAll(/<thead>(.*?)<\/thead>/g)].map(m=>m[1]);
 expect(headings).toHaveLength(2);
 for(const h of headings)expect(h).toMatch(/>Holding<.*>Daily change<.*>Shares<.*>Overall change<.*>C\. value</);
 expect(html).toContain('title="0.12345678">0.12<');
 expect(html).toContain('title="0.004">&lt;0.01<');
 expect(html).toContain('aria-label="Demo two holdings" tabindex="0"');
 expect(html).not.toContain("Delayed market prices");
 expect(html).toMatch(/<summary aria-label="About heatmap prices and changes">i<\/summary>.*15 minutes/);
 expect(html).toContain('dateTime="2026-12-18"');
 expect(html).toContain('aria-label="-1% daily change · Previous close 2026-12-18"');
 expect(html).toContain('aria-label="Daily change unavailable"');
 expect(html).not.toContain(">+10%<");
 expect(html).toContain(">Portfolio Snowflake<");
 expect(html).not.toContain(">Why unavailable?<");
 expect(html).toContain("Checking coverage in Radar");
 expect(html).not.toMatch(/<polygon[^>]*class="[^"]*fill/);
});

it("shows changing market estimates separately from the combined and account snapshots", () => {
 market.live = true;
 try {
  const first = renderToStaticMarkup(<PersonalHoldings scope="fictional-test"/>);
  market.price = 11;
  const next = renderToStaticMarkup(<PersonalHoldings scope="fictional-test"/>);
  for (const markup of [first, next]) {
   expect(markup).not.toContain(">$77.00<");
   expect(markup).not.toContain(">$35.00<");
   expect(markup).not.toContain(">$42.00<");
   expect(markup).toMatch(/<details[^>]*><summary[^>]*>About these values<\/summary>.*1 of 2 positions priced.*<\/details>/);
   expect(markup).toContain("1 of 2 positions compared");
   expect(markup).toContain("Unavailable");
  }
  expect(first).toContain(">$1.48<");
  expect(next).toContain(">$1.36<");
  expect(first).toContain(">+20%<");
  expect(first).toContain(">+$0.25<");
  expect(next).toContain(">+10%<");
 } finally {
  market.live = false;
  market.price = 12;
 }
});

it("offers an explicit saved ticker correction separate from buying or editing holdings values", () => {
 const html=renderToStaticMarkup(<PersonalHoldings scope="fictional-test"/>);
 expect(html).toContain(">Correct saved ticker labels<");
 expect(html).toContain(">Save ticker corrections<");
 expect(html).toContain("Shares, recorded values, gains and older snapshots stay unchanged.");
});

it("puts the delayed portfolio value first and refreshes the account mix without changing its snapshot", () => {
 market.live = true;
 try {
  const first = renderToStaticMarkup(<PersonalHoldings scope="fictional-test"/>);
  market.price = 11;
  const next = renderToStaticMarkup(<PersonalHoldings scope="fictional-test"/>);
  for (const markup of [first, next]) {
   expect(markup).toContain('aria-label="Combined holdings summary"');
   expect(markup).not.toContain("Saved estimated change");
   expect(markup).not.toContain("Recorded account mix");
   expect(markup).not.toContain("% of priced value");
   expect(markup).not.toContain(">Delayed market allocation<");
   expect(markup).toContain(">Since purchase<");
   expect(markup).toContain(">Today<");
   expect(markup).toContain("Waiting for two comparable quotes.");
   expect(markup).not.toContain("Estimated bought value");
   expect(markup).toMatch(/Where it sits.*aria-label="Account mix: Demo two summary".*Unavailable/);
  }
  expect(first).toMatch(/aria-label="Account mix: Demo one summary"[^>]*>.*?<b[^>]*>\$1\.48<\/b>/);
  expect(next).toMatch(/aria-label="Account mix: Demo one summary"[^>]*>.*?<b[^>]*>\$1\.36<\/b>/);
 } finally {
  market.live = false;
  market.price = 12;
 }
});

it("puts saved data tools under their own heading after the dated entry",()=>{
 const html=renderToStaticMarkup(<PersonalHoldings scope="fictional-test"/>);
 const holdings=html.indexOf(">What you hold<");
 const entry=html.indexOf(">Add a dated snapshot<");
 const tools=html.indexOf(">Manage saved holdings<");
 expect(holdings).toBeGreaterThan(0);
 expect(entry).toBeGreaterThan(holdings);
 expect(tools).toBeGreaterThan(entry);
 expect(html).toContain(">About these values<");
 for(const title of ["Correct saved ticker labels","Correct saved share counts","Add app-reported changes"]){
   expect(html.indexOf(">"+title+"<")).toBeGreaterThan(tools);
 }
});

it("keeps the last quote in the row with no inline timestamp or change to fresh coverage",()=>{
 market.live=true;
 market.retain=true;
 try {
  const html=renderToStaticMarkup(<PersonalHoldings scope="fictional-test"/>);
  expect(html).toContain('aria-label="-0.75% daily change · Last quote 17:31 EAT"');
  const rows=[...html.matchAll(/<tr>(.*?)<\/tr>/g)].map(m=>m[1]);
  const row=rows.find(markup=>markup.includes('title="BBB"'))??"";
  expect(row).toContain("$0.32");
  expect(row).toContain("-99.28%");
  expect(row).toContain("Last verified delayed quote at 17:31 EAT");
  expect(row).not.toMatch(/>Last quote|>Previous close|<time/);
  expect(html).toContain("1 of 2 positions priced");
  expect(html).toContain("1 of 2 positions compared");
  expect(row).not.toContain('aria-label="Current value unavailable"');
 } finally {
  market.live=false;
  market.retain=false;
 }
});

it("omits removed rows from current holdings and the chooser while keeping saved history",()=>{
 savedRemoval.value=JSON.stringify({day:fixture[0].day,keys:[JSON.stringify(["Demo one","AAA"])]});
 try {
   const html=renderToStaticMarkup(<PersonalHoldings scope="fictional-test"/>);
   expect(html).not.toContain('aria-label="Demo one holdings"');
   expect(html).toContain('aria-label="Demo two holdings"');
   expect(html).toContain("0 of 1 positions priced");
   expect(html).toContain("Saved snapshot history");
   expect(html).not.toContain("Demo one / AAA");
   expect(html).toContain("Demo two / BBB");
   expect(html).toContain("does not record a sale or add cash");
 } finally {
   savedRemoval.value=null;
 }
});

it("puts a distinct removal menu at the end of each current holding row",()=>{
 const duplicate={...fixture[0].rows[0],account:"Demo two"};
 fixture[0].rows.push(duplicate);
 try {
  const html=renderToStaticMarkup(<PersonalHoldings scope="fictional-test"/>);
  const rows=[...html.matchAll(/<tr>(.*?)<\/tr>/g)].map(m=>m[1]);
  const targetRows=rows.filter(row=>row.includes('title="AAA"'));
  expect(targetRows).toHaveLength(2);
  const targets=targetRows.map((row,i)=>{
   expect(row).toContain('aria-label="Actions for AAA in Demo '+(i===0?"one":"two")+'"');
   expect(row).toMatch(/>Remove holding<.*<\/td>$/);
   return row.match(/popoverTarget="([^"]+)"/)?.[1];
  });
  expect(targets.every(Boolean)).toBe(true);
  expect(new Set(targets).size).toBe(2);
  expect(html).toMatch(/<dialog(?![^>]*\bopen)[^>]*>.*>Are you sure you want to remove this holding\?<.*>No<.*>Yes, remove</);
 } finally {
  fixture[0].rows.pop();
 }
});

it("keeps values at the last close and says the market is closed outside the delayed session", () => {
 market.closed = true;
 try {
  const markup = renderToStaticMarkup(<PersonalHoldings scope="fictional-test"/>);
  expect(markup).toMatch(/aria-label="Combined holdings summary"[^>]*>.*?<b[^>]*>\$1\.23<\/b><span class="muted">Market closed · at the <time dateTime="2026-12-18">2026-12-18<\/time> close<\/span>/);
  expect(markup).toContain("values use the <time dateTime=\"2026-12-18\">2026-12-18</time> closing prices");
 } finally { market.closed = false; }
});
