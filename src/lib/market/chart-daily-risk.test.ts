import {expect,it} from "vitest";
import {chartDailyRisk} from "./chart-daily-risk";
import {parseChartSettings} from "./chart-layouts";
import {dailyIndicators} from "./daily-indicators";

const bars=Array.from({length:60},(_,i)=>{
 const close=100+i;
 return {timestamp:new Date(Date.UTC(2026,0,i+1)).toISOString(),open:close,high:close+1,low:close-1,close,volume:100};
});
const session=bars.at(-1)!.timestamp.slice(0,10);
const history={status:"ok",feed:"sip",session,lastDate:session,source:"Alpaca SIP",bars};

it("uses the same daily values as the movement card",()=>{
 const risk=chartDailyRisk(history,session);
 const stats=dailyIndicators(bars);
 expect(risk).toMatchObject({session,adx:100,atr:2});
 expect(risk?.atrPct).toBe(stats.find(i=>i.name==="ATR %")?.value);
});

it("fails closed on stale history, a different feed or an invalid final candle",()=>{
 expect(chartDailyRisk(history,"2026-03-02")).toBeNull();
 expect(chartDailyRisk({...history,feed:"iex"},session)).toBeNull();
 expect(chartDailyRisk({...history,bars:bars.slice(0,-1)},session)).toBeNull();
 expect(chartDailyRisk({...history,bars:[...bars,null]},session)).toBeNull();
});

it("preserves independent opt-in settings without enabling either by default",()=>{
 expect(parseChartSettings({}).indicators).toEqual([]);
 expect(parseChartSettings({indicators:["atr","adx","atr","unknown"]}).indicators).toEqual(["adx","atr"]);
 expect(parseChartSettings({indicators:["atr"]}).indicators).toEqual(["atr"]);
});
