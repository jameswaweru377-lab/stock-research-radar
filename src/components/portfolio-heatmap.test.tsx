import {renderToStaticMarkup} from "react-dom/server";
import {beforeEach,expect,it,vi} from "vitest";
import {PortfolioHeatmap} from "./portfolio-heatmap";
import type {PortfolioDelayedReading} from "./portfolio-delayed-prices";
import {parseRows} from "@/lib/personal-holdings";

const selected=vi.hoisted(()=>({mode:undefined as "market"|"since-purchase"|undefined}));
vi.mock("react",async importOriginal=>{
  const react=await importOriginal<typeof import("react")>();
  return {...react,useState:(initial:unknown)=>react.useState(selected.mode ?? initial)};
});
const snapshot={day:"2026-12-18",rows:parseRows("Demo A,FICT,1,12,+20\nDemo B,FICT,3,30,0\nDemo B,Unverified example,1,5,+30\nDemo B,OTHER,1,5,+12")};
const delayed:PortfolioDelayedReading={
  key:"FICT,OTHER",now:Date.parse("2026-12-21T15:20:00Z"),phase:"ok",recognized:["FICT","OTHER"],
  marks:{FICT:{price:10,asOf:"2026-12-21T15:04:00Z",dayChangeBps:-200},
    OTHER:{price:5,asOf:"2026-12-21T14:54:00Z",dayChangeBps:250}},
};
beforeEach(()=>{selected.mode=undefined;});

it("defaults to market moves and does not show a saved gain",()=>{
 const html=renderToStaticMarkup(<PortfolioHeatmap snapshot={snapshot} delayed={delayed}/>);
 expect(html).toContain('aria-pressed="true">Market day</button>');
 expect(html).toContain('aria-label="FICT, Demo A, Demo B: -2%"');
 expect(html).not.toContain('aria-label="FICT, Demo A, Demo B: +5%"');
});

it("uses a verified market mark and estimated cost for the since-purchase view",()=>{
 selected.mode="since-purchase";
 const html=renderToStaticMarkup(<PortfolioHeatmap snapshot={snapshot} delayed={{...delayed,
   marks:{...delayed.marks,FICT:{...delayed.marks.FICT,price:11}}}}/>);
 expect(html).toContain('aria-pressed="true">Since purchase</button>');
 expect(html).toContain('aria-label="FICT, Demo A, Demo B: +10%"');
 expect(html).toContain('aria-label="OTHER, Demo B: Unavailable"');
});

it("shows daily moves only for current marks, instead of backfilling missing marks with saved gains",()=>{
  selected.mode="market";
  const html=renderToStaticMarkup(<PortfolioHeatmap snapshot={snapshot} delayed={delayed}/>);
  expect(html).toContain('aria-pressed="true">Market day</button>');
  expect(html).toContain('aria-label="FICT, Demo A, Demo B: -2%"');
  expect(html).toContain('aria-label="Unverified example, Demo B: Unavailable"');
  expect(html).toContain('aria-label="OTHER, Demo B: Unavailable"');
});

it("keeps the same holdings visible as unavailable when the market is closed",()=>{
  selected.mode="market";
  const html=renderToStaticMarkup(<PortfolioHeatmap snapshot={snapshot} delayed={{...delayed,phase:"closed",marks:{}}}/>);
  expect(html).toContain("No current daily moves");
  expect(html).toContain('aria-label="FICT, Demo A, Demo B: Unavailable"');
});
it("shows the dated saved close before regular-session quotes are available",()=>{
  selected.mode="market";
  const html=renderToStaticMarkup(<PortfolioHeatmap snapshot={snapshot} delayed={{
    ...delayed,now:Date.parse("2026-12-21T12:00:00Z"),marks:{},phase:"closed",
    completed:{session:"2026-12-18",source:"Alpaca SIP",adjustmentMethod:"split",changes:{FICT:375}},
  }}/>);
  expect(html).toContain("Last completed session");
  expect(html).toContain('dateTime="2026-12-18"');
  expect(html).toContain('aria-label="FICT, Demo A, Demo B: +3.75% · Previous close 2026-12-18"');
  expect(html).toContain('aria-label="OTHER, Demo B: Unavailable"');
});

it("labels any previous close by date when current-session readings also exist",()=>{
  selected.mode="market";
  const html=renderToStaticMarkup(<PortfolioHeatmap snapshot={snapshot} delayed={{
    ...delayed,completed:{session:"2026-12-18",source:"Alpaca SIP",adjustmentMethod:"split",changes:{FICT:375,OTHER:200}},
  }}/>);
  expect(html).toContain('dateTime="2026-12-21"');
  expect(html).toContain('aria-label="FICT, Demo A, Demo B: -2%"');
  expect(html).toContain('aria-label="OTHER, Demo B: +2% · Previous close 2026-12-18"');
});

it("labels a held-over flat reading by EAT trading time and does not use it for since-purchase",()=>{
  const reading:PortfolioDelayedReading={...delayed,phase:"unavailable",marks:{},sessionMoves:{
    key:delayed.key,session:"2026-12-21",moves:{FICT:{dayChangeBps:0,asOf:"2026-12-21T14:45:00Z"}},
  }};
  const html=renderToStaticMarkup(<PortfolioHeatmap snapshot={snapshot} delayed={reading}/>);
  expect(html).toContain('aria-label="FICT, Demo A, Demo B: 0% · Last quote 17:45 EAT"');
  expect(html).toContain('dateTime="2026-12-21T14:45:00Z"');
  selected.mode="since-purchase";
  const since=renderToStaticMarkup(<PortfolioHeatmap snapshot={snapshot} delayed={reading}/>);
  expect(since).not.toContain("Last quote");
  expect(since).toContain('aria-label="FICT, Demo A, Demo B: Unavailable"');
});

it.each(["market","since-purchase"] as const)("groups both %s modes by business, combines exact tickers and keeps unidentified holdings",mode=>{
 selected.mode=mode;
 const grouped={day:"2026-12-18",rows:parseRows("Demo A,NVDA,1,10,0\nDemo B,NVDA,2,20,0\nDemo A,FICT,1,10,0\nDemo B,Unverified example,1,5,+30")};
 const html=renderToStaticMarkup(<PortfolioHeatmap snapshot={grouped} delayed={{...delayed,key:"FICT,NVDA",recognized:["NVDA","FICT"],businessGroups:{FICT:"health"},marks:{
  NVDA:{price:12,asOf:"2026-12-21T15:04:00Z",dayChangeBps:200},
  FICT:{price:8,asOf:"2026-12-21T15:04:00Z",dayChangeBps:-300}
 }}}/>);
 expect(html).toContain('data-sector="tech"');
 expect(html).toContain('data-sector="health"');
 expect(html).toContain('data-sector="rest"');
 expect(html.match(/aria-label="NVDA, Demo A, Demo B:/g)).toHaveLength(1);
 expect(html).toContain('aria-label="Unverified example, Demo B: Unavailable"');
 expect(html).toContain("equal-weight average");
});

it.each(["market","since-purchase"] as const)("keeps %s mode descriptions off the main heatmap while preserving its information disclosure",mode=>{
 selected.mode=mode;
 const html=renderToStaticMarkup(<PortfolioHeatmap snapshot={snapshot} delayed={delayed}/>);
 const info=html.match(/<details\b[^>]*>[\s\S]*?<\/details>/)?.[0];
 expect(info).toContain('aria-label="About heatmap prices and changes"');
 expect(info).not.toMatch(/<details\b[^>]*\bopen(?:=|\s|>)/);
 if(mode==="market"){
   expect(info).toContain("Alpaca delayed SIP");
   expect(info).toContain('dateTime="2026-12-21"');
 }
 const visible=html.replace(info!, "");
 expect(visible).not.toContain("Bigger tiles show bigger moves");
 expect(visible).not.toContain("Regular session · 15 minutes behind");
 expect(visible).not.toContain("Estimated using delayed market quotes");
 expect(visible).not.toContain("Grey: flat, unavailable or older session");
 expect(visible).not.toContain("Read the moves by holding");
 expect(visible.match(/role="listitem"/g)).toHaveLength(3);
 expect(visible).toContain("Business groups and holdings coverage");
});
