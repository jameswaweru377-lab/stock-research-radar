import {renderToStaticMarkup} from "react-dom/server";
import {expect,it,vi} from "vitest";
vi.mock("next/link",()=>({default:({children}:{children:unknown})=><a>{children as never}</a>}));
import {MoversCard} from "./forward-movers";
const cell={waiting:null,open:null,closed:{trades:0,wins:0,returnPct:0}};
const side=(value:number)=>({value,returnPct:0,invested:1,trades:2,maxDrawdownPct:1,log:[]});
const signals=Object.fromEntries(["EMA + RSI trend","Candlestick patterns","SMC structure","Combined confluence"].map(s=>[s,cell]));
it("shows each pick with six strategies on a $1,000 budget, green when up and red when down",()=>{
 const report={capital:1000,rows:[
  {symbol:"AAA",pickedOn:"2026-12-17",changePct:-31.2,status:"running" as const,note:"",days:3,grok:side(1080),gemini:side(940),orders:[{symbol:"AAA",rule:"grok" as const,side:"sell" as const,slices:2}],signals},
  {symbol:"BBB",pickedOn:"2026-12-18",changePct:44,status:"waiting" as const,note:"Picked on 2026-12-18. Starts at the first open after that day closes.",days:0,grok:null,gemini:null,orders:[],signals:null},
 ]};
 const html=renderToStaticMarkup(<MoversCard report={report} live={{asOf:"2026-12-18T17:00:00Z",date:"2026-12-18",delayMinutes:15,error:null}}/>);
 for(const t of ["Grok","Gemini","EMA + RSI trend","Candlestick patterns","SMC structure","Combined confluence"])expect(html).toContain(t);
 expect(html).toContain("$1,080 (+8.0%)");expect(html).toContain("$940 (−6.0%)");
 expect(html).toContain("d-up");expect(html).toContain("d-down");
 expect(html).toContain("Next open: sell 2 of 3 parts");expect(html).toContain("−31.2% on");expect(html).toContain("Starts at the first open");
});
it("says so when nothing has been picked",()=>{
 expect(renderToStaticMarkup(<MoversCard report={{capital:1000,rows:[]}}/>)).toContain("No stocks picked yet");
});
