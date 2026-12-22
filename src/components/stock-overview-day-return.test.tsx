import {beforeEach,expect,it,vi} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {SymbolOverview} from "./symbol-overview";
import {listingDisplayQuote} from "../lib/market/display-quote";
import {normalizeAlpacaSnapshots,type AlpacaMarketEvidence} from "../lib/market/alpaca";
import {currentSessionQuote,type SessionQuote} from "../lib/market/session-quote";

const mock=vi.hoisted(()=>({quote:null as SessionQuote|null,snapshot:null as AlpacaMarketEvidence|null,checkedAt:0,plotDay:"2026-12-21",trade:null as {symbol:string;p:number;t:string}|null}));
vi.mock("./use-live-trade",()=>({useLiveTrade:()=>mock.trade}));
vi.mock("./use-session-quotes",async original=>({
 ...await original<typeof import("./use-session-quotes")>(),
 useSessionQuoteReading:()=>({quotes:{FAKE:mock.quote},snapshots:{FAKE:mock.snapshot},candleChanges:{},checkedAt:mock.checkedAt}),
}));
vi.mock("./use-live-intraday",async original=>({
 ...await original<typeof import("./use-live-intraday")>(),
 useLiveIntraday:()=>({symbol:"FAKE",date:mock.plotDay,feed:"sip+iex",source:"Fixture SIP history · IEX live",fetchedAt:0,bars:[
  {timestamp:"2026-12-21T14:30:00Z",open:0.67,close:0.67,high:0.67,low:0.67,volume:5},
  {timestamp:"2026-12-21T14:31:00Z",open:0.70,close:0.70,high:0.70,low:0.70,volume:5},
 ]}),
}));
const now=new Date("2026-12-21T15:04:00Z");
const prevAt="2026-12-18T05:00:00Z";
const bar=(c:number,t:string)=>({o:c,h:c,l:c,c,v:10,t});
function evidence(mark:number,prior:number,previousAt=prevAt){
 const source=normalizeAlpacaSnapshots({FAKE:{
  latestTrade:{p:mark,t:"2026-12-21T15:03:00Z",s:10},
  dailyBar:bar(mark,"2026-12-21T05:00:00Z"),
  prevDailyBar:bar(prior,previousAt),
 }},now).FAKE;
 mock.quote=currentSessionQuote(source,"FAKE",now);mock.snapshot=source.marketEvidence??null;
}
beforeEach(()=>{mock.trade=null;mock.checkedAt=now.valueOf();mock.plotDay="2026-12-21";evidence(0.68,0.90);});
const saved=listingDisplayQuote("FAKE",{date:"2026-12-18",close:0.58,change:-50,volume:99,relativeVolume:null});
const overview=()=>renderToStaticMarkup(<SymbolOverview symbol="FAKE" initialQuote={saved}/>);
function pill(html:string){
 const label=html.match(/1 day<\/span><strong[^>]*>([^<]+)<\/strong>/);
 expect(label).not.toBeNull();
 return label![1];
}

it("gives the header and 1-day pill one current mark and prior close despite a different saved SIP close and last plotted bar",()=>{
 const html=overview();
 expect(html).toContain("Down $0.22, or 24.44%");
 expect(pill(html)).toBe("−24.44%");
 expect(html).toContain("IEX prior close (Fri) 0.90");
 expect(html).not.toContain("Prev close (Fri) 0.58");
 expect(html).toContain("Fixture SIP history");
});

it("moves the header and 1-day pill with a newer IEX stream trade, against the same IEX prior close",()=>{
 mock.trade={symbol:"FAKE",p:0.72,t:"2026-12-21T15:03:30Z"};
 const html=overview();
 expect(html).toContain("Down $0.18, or 20.00%");
 expect(pill(html)).toBe("−20.00%");
 expect(html).toContain("Alpaca IEX stream, live");
 expect(html).toContain("IEX prior close (Fri) 0.90");
});

it("keeps the snapshot when the stream trade is older than it",()=>{
 mock.trade={symbol:"FAKE",p:0.72,t:"2026-12-21T15:02:00Z"};
 const html=overview();
 expect(html).toContain("Down $0.22, or 24.44%");
 expect(html).not.toContain("Alpaca IEX stream, live");
});

it.each(["old close","no close","no live quote","stale trade","feed mismatch","unknown source","indicative quote"])("withholds 1-day change and its reference line when %s",kind=>{
 switch(kind){
  case "old close":evidence(0.68,0.90,"2026-12-17T05:00:00Z");break;
  case "no close":mock.quote={...mock.quote!,previousClose:null,previousCloseAsOf:null};break;
  case "no live quote":mock.quote=null;break;
  case "stale trade":mock.quote={...mock.quote!,status:"stale"};break;
  case "feed mismatch":mock.snapshot={...mock.snapshot!,feed:"delayed_sip",source:"Alpaca consolidated delayed SIP snapshot"};break;
  case "unknown source":mock.snapshot=null;break;
  case "indicative quote":mock.quote={...mock.quote!,priceKind:"indicative-midpoint"};break;
 }
 const html=overview();
 expect(pill(html)).toBe("—");
 expect(html).toContain("Change unavailable");
 expect(html).not.toMatch(/(?:Prev|prior) close \(Fri\)/);
 expect(html).not.toContain("Down $0.22, or 24.44%");
});

it("keeps the percentage identical for a liquid-price control",()=>{
 evidence(140.20,140);const html=overview();
 expect(html).toContain("Up $0.20, or 0.14%");
 expect(pill(html)).toBe("+0.14%");
 expect(html).toContain("IEX prior close (Fri) 140.00");
});

it("keeps a verified completed-session return when the market is closed",()=>{
 mock.quote=null;mock.snapshot=null;mock.checkedAt=new Date("2026-12-19T15:04:00Z").valueOf();
 const html=overview();
 expect(pill(html)).toBe("−50.00%");
 expect(html).toContain("Down $0.58, or 50.00%");
 expect(html).toContain("Completed SIP session");
});

it("keeps a verified live return but removes its reference from a different plotted session",()=>{
 mock.plotDay="2026-12-18";const html=overview();
 expect(pill(html)).toBe("−24.44%");
 expect(html).toContain("Chart bars are from 2026-12-18.");
 expect(html).not.toContain("IEX prior close (Fri) 0.90");
});
