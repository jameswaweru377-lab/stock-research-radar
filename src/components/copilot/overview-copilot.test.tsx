import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import {KeyNumbers,SafetyExit} from "./overview-copilot";
import {liveTrade,type CopilotReading} from "../../lib/copilot/trade";
import {normalizeAlpacaSnapshots} from "../../lib/market/alpaca";

const now=new Date("2026-12-10T19:13:08Z");
const evidence=(t:string,feed:"iex"|"delayed_sip"="iex")=>normalizeAlpacaSnapshots({SNDK:{latestTrade:{t,p:251.4,s:100}}},now,feed).SNDK?.marketEvidence;
const reading:CopilotReading={symbol:"SNDK",asOf:now.toISOString(),session:"regular",flags:{C:false,F:false},coverage:100,spread:null,minuteAtr:null,dailyAtr:null,hourRange:2,minuteSource:null,dailySource:null,minuteAsOf:null,dailyAsOf:null,events:[],eventWarning:null,relativeVolume:null,openingHigh:null,openingLow:null,vwapDistance:null,vwap:null,previous:null,premarket:null,minuteBars:[{timestamp:"2026-12-10T18:57:00Z",open:240,high:241,low:239,close:240,volume:10}]};

describe("live IEX price",()=>{
 it("takes only a current IEX trade",()=>{
  expect(liveTrade(evidence("2026-12-10T19:13:05Z"))).toEqual({price:251.4,asOf:"2026-12-10T19:13:05Z"});
  expect(liveTrade(evidence("2026-12-10T18:50:00Z"))).toBeNull();
  expect(liveTrade(evidence("2026-12-10T18:57:00Z","delayed_sip"))).toBeNull();
  expect(liveTrade(undefined)).toBeNull();
 });
 it("uses the live trade as the calculator entry",()=>{
  const html=renderToStaticMarkup(<SafetyExit reading={{...reading,live:{price:251.4,asOf:"2026-12-10T19:13:05Z"}}}/>);
  expect(html).toContain('placeholder="251.40 (live IEX)"');
  expect(html).toContain("$248.40");
 });
 it("labels the fallback price as delayed",()=>{
  const html=renderToStaticMarkup(<SafetyExit reading={{...reading,live:null}}/>);
  expect(html).toContain('placeholder="240.00 (delayed)"');
 });
 it("puts the four key answers together and gives no verdict on a one-exchange spread",()=>{
  const html=renderToStaticMarkup(<KeyNumbers reading={{...reading,spread:{dollars:.74,percent:.853,asOf:now.toISOString(),source:"Alpaca IEX snapshot",status:"current"}}}/>);
  for(const text of ["Is now a bad moment?","Cheap to trade?","Typical move","Next big event","$0.74","IEX, one exchange","broker"])expect(html).toContain(text);
  expect(html).not.toContain("Expensive</span>");
 });
 it("says when the hourly move comes from an earlier session and starts from the last price",()=>{
  const early={...reading,live:null,minuteBars:[],hourRangeSession:"2026-12-09",lastPrice:{price:87,kind:"delayed" as const}};
  const exit=renderToStaticMarkup(<SafetyExit reading={early}/>);
  expect(exit).toContain('placeholder="87.00 (delayed)"');expect(exit).toContain("$84.00");expect(exit).toContain("Wed 9 Dec");
  expect(renderToStaticMarkup(<KeyNumbers reading={early}/>)).toContain("Per hour: from Wed 9 Dec");
 });
});
