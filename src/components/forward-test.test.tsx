import {expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {Overview,Sectors,OneStock,ForwardTest} from "./forward-test";
import {appendBars,buildReport,launchState,FORWARD_SYMBOLS,type FBar} from "../lib/market/forward-test";
function bars(n:number):FBar[]{const out:FBar[]=[];const d=new Date("2025-01-01T00:00:00Z");let p=100;while(out.length<n){if(d.getUTCDay()%6){out.push([d.toISOString().slice(0,10),p,p*1.01,p*0.99,p*1.002]);p*=1.002;}d.setUTCDate(d.getUTCDate()+1);}return out;}
const all=Object.fromEntries(FORWARD_SYMBOLS.map(s=>[s,bars(240)]));
const state=launchState(Object.fromEntries(FORWARD_SYMBOLS.map(s=>[s,all[s].slice(0,215)])),new Date());
appendBars(state,all,"2099-01-01");
const report=buildReport(state);
it("shows the three whole-portfolio results and says it is too early",()=>{
 const html=renderToStaticMarkup(<Overview report={report}/>);
 expect(html).toContain("Just holding");expect(html).toContain("Grok trend");expect(html).toContain("Gemini buy-the-dip");
 expect(html).toContain("Too early to judge");
});
it("splits the portfolio into sectors with every stock in one",()=>{
 const html=renderToStaticMarkup(<Sectors report={report}/>);
 for(const name of ["Market funds","Technology","Finance","Health","Energy"])expect(html).toContain(name);
 for(const s of FORWARD_SYMBOLS)expect(html).toContain(">"+s+"<");
});
it("has the rule and stock pickers for one stock",()=>{
 const html=renderToStaticMarkup(<OneStock report={report}/>);
 expect(html).toContain("Grok trend");expect(html).toContain("<optgroup");expect(html).toContain("Trades");
});
it("starts on a loading card inside the site's page cover",()=>{
 const html=renderToStaticMarkup(<ForwardTest/>);
 expect(html).toContain("Live paper test");expect(html).toContain("Loading");
});
import {LiveCard} from "./forward-test";
it("shows orders waiting for the open, and says prices are delayed",()=>{
 const orders={date:"2026-12-18",items:[{symbol:"NVDA",rule:"grok" as const,side:"buy" as const,slices:3},{symbol:"NVDA",rule:"gemini" as const,side:"sell" as const,slices:1}]};
 const html=renderToStaticMarkup(<LiveCard orders={orders} live={{asOf:"2026-12-18T13:55:00Z",date:null,delayMinutes:15,error:null}}/>);
 expect(html).toContain("Waiting for the open");expect(html).toContain("Buy 3 of 3 parts");expect(html).toContain("15 minutes behind");expect(html).toContain("Waiting");
 const open=renderToStaticMarkup(<LiveCard orders={orders} live={{asOf:"2026-12-18T15:10:00Z",observations:{NVDA:"2026-12-18T14:54:00Z"},date:"2026-12-18",delayMinutes:15,error:null}}/>);
 expect(open).toContain("Live now");expect(open).toContain("Filled at the open");
});
import {SignalCard} from "./forward-test";
it("lists signal strategies by steady and volatile stocks with green and red results",()=>{
 const none={waiting:null,open:null,closed:{trades:0,wins:0,returnPct:0}};
 const cells={a:{...none,open:{direction:"long" as const,entryDate:"2026-12-18",entry:100,last:104,returnPct:4}},b:{...none,open:{direction:"short" as const,entryDate:"2026-12-18",entry:100,last:103,returnPct:-3}},c:{...none,waiting:"long" as const},d:{...none,closed:{trades:2,wins:1,returnPct:1.5}}};
 const html=renderToStaticMarkup(<SignalCard live={false} book={{returnPolicy:"entry-notional-v2",horizon:5,strategies:["a","b","c","d"] as never,groups:[{name:"Steady stocks",rows:[{symbol:"MSFT",cells}]},{name:"Volatile stocks",rows:[]}]}}/>);
 expect(html).toContain("Steady stocks");expect(html).toContain("Volatile stocks");
 expect(html).toContain("d-up");expect(html).toContain("Bought +4.00%");
 expect(html).toContain("d-down");expect(html).toContain("Sold short −3.00%");
 expect(html).toContain("Waiting: buy");expect(html).toContain("2 done, 1 won");
});
import {pollState} from "./forward-test";
it("only marks orders with matching observations and expires the display on failure",()=>{
 const orders={date:"2026-12-18",items:FORWARD_SYMBOLS.map(symbol=>({symbol,rule:"grok" as const,side:"buy" as const,slices:3}))};
 const live={date:orders.date,asOf:"2026-12-18T14:47:00Z",observations:{SPY:"2026-12-18T14:31:00Z"},delayMinutes:15,error:null};
 const html=renderToStaticMarkup(<LiveCard orders={orders} live={live}/>);
 expect(html.match(/Filled at the open/g)).toHaveLength(1);
 const prev={kind:"ok" as const,orders,live,report};
 const stale=pollState(prev,{kind:"error",message:"offline"});
 expect(stale).toMatchObject({kind:"ok",live:{date:null,error:"offline",asOf:live.asOf}});
 expect(pollState(prev,{kind:"signin",message:"expired"}).kind).toBe("signin");
});
