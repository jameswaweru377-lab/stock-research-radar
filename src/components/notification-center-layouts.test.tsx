import {renderToStaticMarkup} from "react-dom/server";
import {expect,it,vi} from "vitest";
import {NotificationCenter} from "./notification-center";

const fixtures=vi.hoisted(()=>({rows:[] as unknown[]}));
vi.mock("./server-notification-inbox",()=>({
  useServerNotifications:()=>({state:{rows:fixtures.rows,unread:4}}),markServerNotifications:vi.fn(),
}));
vi.mock("./local-notices",()=>({
  getSnapshot:()=>"",subscribe:()=>()=>{},
  serverSnapshot:JSON.stringify({
    state:{status:"ready",preferences:{},readIds:[]},riskStatus:"off",nightlyStatus:"off",
    notices:[{id:"report:daily:2026-12-18",code:"daily-report-ready",kind:"report",severity:"attention",
      title:"Session report found",detail:"US session 2026-12-18. Some evidence is missing or incomplete. Saved session archive.",
      source:"Public research summary",asOf:new Date().toISOString(),href:"/reports"}],
  }),
}));

const timestamp=new Date().toISOString();
const row=(id:string,kind:string,title:string,body:string,data:Record<string,unknown>={},symbol?:string)=>
  ({id,kind,title,body,symbol,url:"/market-analysis",created_at:timestamp,read_at:null,
    data:{source:"Fixture feed",asOf:timestamp,...data}});
const digestBody="Gainers: FICT +3.16%; Losers: DEMO -0.34%; Watchlist: None. Overnight · BOATS. After-hours data unavailable or stale.";
const recapData={gainers:[{symbol:"FICT",change:3.16}],losers:[{symbol:"DEMO",change:-0.34}],watchlist:[]};

it("renders stock moves, recaps, and session reports with distinct layouts and appropriate actions",()=>{
  fixtures.rows=[
    row("one","watchlist-move","FICT +3.16%","Fictional alert",{},"FICT"),
    row("two","digest","Overnight & after hours",digestBody,recapData),
    row("three","test","Radar test notification","This is a test."),
  ];
  const html=renderToStaticMarkup(<NotificationCenter/>);
  expect(html).toContain('data-layout="stock"');
  expect(html).toContain('data-layout="recap"');
  expect(html).toContain('data-layout="session"');
  expect(html).toContain("Evidence incomplete");
  expect(html).toContain("View market recap");
  expect(html).toContain("Open report");
  expect(html).toContain("After-hours data unavailable or stale.");
  expect(html).not.toContain("Gainers: FICT");
  expect(html).toMatch(/<dt[^>]*>Gainers<\/dt>/);
  expect(html).toMatch(/<dt[^>]*>Losers<\/dt>/);
  expect(html).not.toContain("Show price chart");
  expect(html).toContain("This is a test.");
});

it("keeps original recap text when structured data is missing or has invalid moves",()=>{
  fixtures.rows=[
    row("old","digest","Legacy overnight summary",digestBody),
    row("bad","digest","Malformed overnight summary","Keep this summary intact",{
      ...recapData,gainers:[{symbol:"FAKE",change:-3},{symbol:"MISSING",change:null}],
    }),
  ];
  const html=renderToStaticMarkup(<NotificationCenter/>);
  expect(html).toContain("Gainers: FICT +3.16%; Losers: DEMO -0.34%; Watchlist: None.");
  expect(html).toContain("Keep this summary intact");
  expect(html).not.toContain(">FAKE<");
  expect(html).not.toContain(">MISSING<");
});

it("gives verified stock moves a headline and gives valid recap moves proportional bars without inventing research statuses",()=>{
 fixtures.rows=[
  row("move","watchlist-move","FICT +3.16%","Saved quote context",{},"FICT"),
  row("wrong","watchlist-move","OTHER +9.20%","Unchanged fallback body",{},"FICT"),
  row("digest","digest","Overnight & after hours",digestBody,recapData),
  row("event","event","FICT: research status changed","Research evidence gates. Not an investment recommendation.",{},"FICT"),
 ];
 const html=renderToStaticMarkup(<NotificationCenter/>);
 expect(html).toContain('data-move-headline="up"');
 expect(html).toContain('aria-label="FICT +3.16%"');
 expect(html).not.toContain('aria-label="FICT +9.20%"');
 expect(html).toContain('data-recap-bar="down"');
 expect(html).toContain("Review source evidence");
 expect(html).not.toContain("Research score eligible");
 expect(html).toContain("Unchanged fallback body");
});

it("places compact notices and tall recaps in independent lanes with accurate unread labels",()=>{
 fixtures.rows=[
  row("first","watchlist-move","FICT +3.16%","Latest alert",{},"FICT"),
  row("second","digest","Overnight & after hours",digestBody,recapData),
 ];
 const html=renderToStaticMarkup(<NotificationCenter/>);
 expect(html).toMatch(/<h1[^>]*>Notifications<\/h1>/);
 expect(html).toMatch(/<h2[^>]*id="notification-inbox-title"[^>]*>Alert inbox<\/h2>/);
 expect(html).toContain('data-alert-lane="updates"');
 expect(html).toContain('data-alert-lane="recaps"');
 expect(html).toContain('aria-label="4 unread market alerts"');
 expect(html).toContain('aria-label="1 unread report notices"');
 expect(html).not.toContain("Show price chart");
 expect(html).toContain("Browse research changes");
});

it("keeps retained older reports visible and separates paginated server history",()=>{
 fixtures.rows=Array.from({length:25},(_,i)=>({...row("old-"+i,"test","Old retained alert "+i,"Saved alert"),created_at:"2026-01-04T12:00:00Z"}));
 const html=renderToStaticMarkup(<NotificationCenter/>);
 expect(html).toContain("Old retained alert 24");
 expect(html).toContain('aria-label="Notification pages"');
 expect(html).toContain('>Next page</button>');
 expect(html).not.toContain('data-alert-lane="recaps"');
});

it.each([
  ["momentum-reversal","momentum reversal"],
  ["early-momentum","early momentum"],
  ["confirmed-breakout","confirmed breakout"],
])("renders %s as a compact Momentum Radar notice only", (stage,label)=>{
  fixtures.rows=[row("signal","runner","FICT: "+label,"Long saved notification body",{
    source:"Momentum Radar",signal:"momentum",stage,score:27.6,
  },"FICT")];
  const html=renderToStaticMarkup(<NotificationCenter/>);
  expect(html).toContain('data-layout="momentum"');
  expect(html).toContain("Stock move");
  expect(html).toContain(`FICT · ${label} (score 28/100)`);
  expect(html).toContain('dateTime="'+timestamp+'"');
  expect(html).toContain('aria-label="Actions for FICT: '+label+'"');
  expect(html).not.toContain("Long saved notification body");
  expect(html).not.toContain("Open alert");
});

it("does not compact a generic runner or an unsupported Momentum stage",()=>{
  fixtures.rows=[
    row("runner","runner","FICT +3.16%","Ordinary move",{stage:"early-momentum",score:28},"FICT"),
    row("unmatched","runner","UNKN: overextended","Retained unsupported signal",{
      source:"Momentum Radar",signal:"momentum",stage:"overextended",score:77,
    },"UNKN"),
  ];
  const html=renderToStaticMarkup(<NotificationCenter/>);
  expect(html).not.toContain('data-layout="momentum"');
  expect(html).toContain('data-layout="stock"');
  expect(html).toContain("Ordinary move");
  expect(html).toContain("Retained unsupported signal");
  expect(html).not.toContain("Open alert");
});

it("makes stock moves and Momentum cards link to the ticker overview without the old footer",()=>{
 fixtures.rows=[
  {...row("stock","watchlist-move","FICT +3.16%","Pre-market · 08:45 EAT",{source:"Unique stock provider"}, "FICT"),url:"/chart/FICT"},
  {...row("momentum","runner","MOM: early momentum","Keep the compact Momentum layout",{
   source:"Momentum Radar",signal:"momentum",stage:"early-momentum",score:28,
  },"MOM"),url:"https://broker.invalid/MOM"},
 ];
 const html=renderToStaticMarkup(<NotificationCenter/>);
 expect(html).toMatch(/<a[^>]*aria-label="View FICT stock overview"[^>]*href="\/stocks\/FICT"[^>]*><\/a>/);
 expect(html).toMatch(/<a[^>]*aria-label="View MOM stock overview"[^>]*href="\/stocks\/MOM"[^>]*><\/a>/);
 expect(html).toMatch(/<button[^>]*aria-label="Actions for FICT \+3\.16%"[^>]*aria-haspopup="menu"/);
 expect(html).toMatch(/<button[^>]*aria-label="Actions for MOM: early momentum"[^>]*aria-haspopup="menu"/);
 expect(html).toContain('data-move-headline="up"');
 expect(html).toContain("+3.16%");
 expect(html).toContain("Pre-market · 08:45 EAT");
 expect(html).toContain("MOM · early momentum (score 28/100)");
 expect(html).not.toContain("Unique stock provider");
 expect(html).not.toContain("Open alert");
 expect(html).not.toMatch(/href="(?:\/chart\/FICT|https:\/\/broker\.invalid\/MOM)"/);
});

it("keeps stock moves without a safe ticker readable and non-clickable",()=>{
 fixtures.rows=[
  {...row("absent","watchlist-move","UNVERIFIED +3.00%","Saved session note"),url:"/stocks/UNVERIFIED"},
  {...row("unsafe","runner","Untrusted ticker","Saved result",{},"BAD/../x?z"),url:"https://broker.invalid/saved"},
  {...row("whitespace","runner","Malformed ticker","Whitespace must not be mapped to a company",{},"FICT\n"),url:"/stocks/FICT"},
 ];
 const html=renderToStaticMarkup(<NotificationCenter/>);
 expect(html).toContain("UNVERIFIED +3.00%");
 expect(html).toContain("Saved session note");
 expect(html).toContain("Untrusted ticker");
 expect(html).toContain("Actions for Untrusted ticker");
 expect(html).not.toMatch(/href="(?:\/stocks\/|https:\/\/broker.invalid)/);
 expect(html).not.toContain("Open alert");
});


it("shows unread messages by default and keeps read notices out of the All feed",()=>{
 fixtures.rows=[
  row("new","test","Unread alert fixture","Unread alert body"),
  {...row("read","test","Read alert fixture","Read alert body"),read_at:timestamp},
 ];
 const html=renderToStaticMarkup(<NotificationCenter/>);
 expect(html).toContain("Unread alert fixture");
 expect(html).not.toContain("Read alert fixture");
 expect(html).toContain("Older messages");
});
