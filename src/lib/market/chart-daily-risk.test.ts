import {expect,it} from "vitest";
import {chartDailyRisk,dailyTrendSummary} from "./chart-daily-risk";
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
 expect(risk).toMatchObject({session,adx:100,atr:2,close:159,sma20:149.5,sma50:134.5});
 expect(risk?.atrPct).toBe(stats.find(i=>i.name==="ATR %")?.value);
});

it("fails closed on stale history, a different feed or an invalid final candle",()=>{
 expect(chartDailyRisk(history,"2026-03-02")).toBeNull();
 expect(chartDailyRisk({...history,feed:"iex"},session)).toBeNull();
 expect(chartDailyRisk({...history,bars:bars.slice(0,-1)},session)).toBeNull();
 expect(chartDailyRisk({...history,bars:[...bars,null]},session)).toBeNull();
});

it("keeps mixed daily horizons separate instead of voting on direction",()=>{
 const mixed=dailyTrendSummary({close:141.22,sma20:139.39,sma50:174.14});
 expect(mixed.badges).toEqual([{text:"Short-term bullish",tone:"up"},{text:"Longer-term bearish",tone:"down"}]);
 expect(mixed.description).toBe("Price is above its 20-day average but below its 50-day average.");
});

it("reports only available horizons and labels exact equality neutral",()=>{
 expect(dailyTrendSummary({close:100,sma20:100,sma50:null})).toEqual({
  badges:[{text:"Short-term neutral",tone:"neutral"}],description:"Price is at its 20-day average.",
 });
 expect(dailyTrendSummary({close:null,sma20:100,sma50:100}).badges).toEqual([]);
 expect(dailyTrendSummary({close:100,sma20:90,sma50:80}).description).toBe("Price is above its 20- and 50-day averages.");
});

it("preserves independent opt-in settings without enabling either by default",()=>{
 expect(parseChartSettings({}).indicators).toEqual([]);
 expect(parseChartSettings({indicators:["atr","adx","atr","unknown"]}).indicators).toEqual(["adx","atr"]);
 expect(parseChartSettings({indicators:["atr"]}).indicators).toEqual(["atr"]);
});
