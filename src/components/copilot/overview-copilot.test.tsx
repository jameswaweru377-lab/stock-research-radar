import {renderToStaticMarkup} from "react-dom/server";
import {describe,expect,it} from "vitest";
import {OverviewCopilotReading} from "./overview-copilot";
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
 it("shows it with its trade time and uses it as the calculator entry",()=>{
  const html=renderToStaticMarkup(<OverviewCopilotReading reading={{...reading,live:{price:251.4,asOf:"2026-12-10T19:13:05Z"}}}/>);
  expect(html).toContain("Live price (IEX)");
  expect(html).toContain("$251.40");
  expect(html).toContain("22:13:05 EAT");
  expect(html).toContain('placeholder="251.40 (live IEX)"');
  expect(html).toContain("$248.40");
 });
 it("labels the fallback price as delayed",()=>{
  const html=renderToStaticMarkup(<OverviewCopilotReading reading={{...reading,live:null}}/>);
  expect(html).toContain("Unavailable right now");
  expect(html).toContain('placeholder="240.00 (delayed)"');
 });
});
