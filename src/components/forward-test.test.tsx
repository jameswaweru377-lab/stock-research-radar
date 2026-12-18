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
