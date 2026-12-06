import {sma,ema,rsi,bollinger,macd} from "../market/chart-tools";
import type {ChartBar} from "../market/chart-intervals";
export type IndicatorReading={term:string;value:number|null;words:string;historical:string};
const historical="Not measured yet for this exact reading and next-hour outcome.";
export function indicatorReadings(bars:readonly ChartBar[]):IndicatorReading[]{
 const values=bars.map(b=>b.close),last=values.at(-1);
 const get=(v:(number|null)[])=>v.at(-1)??null;
 const avg=(term:string,value:number|null):IndicatorReading=>({term,value,words:value===null||last===undefined?"Not enough closed candles":last>value?"Price is above its recent average":last<value?"Price is below its recent average":"Price is at its recent average",historical});
 const strength=get(rsi(values)),bands=bollinger(values),upper=get(bands.upper),lower=get(bands.lower),hist=get(macd(values).histogram);
 return [
 avg("SMA 20",get(sma(values,20))),avg("EMA 20",get(ema(values,20))),avg("EMA 50",get(ema(values,50))),
 {term:"RSI 14",value:strength,words:strength===null?"Not enough closed candles":strength>=70?"Strong, conventionally overbought":strength<=30?"Weak, conventionally oversold":strength>=55?"Strong, not overbought":strength<=45?"Weak, not oversold":"Near the middle",historical},
 {term:"MACD histogram",value:hist,words:hist===null?"Not enough closed candles":hist>0?"Momentum is above its smoothed line":hist<0?"Momentum is below its smoothed line":"Momentum is at its smoothed line",historical},
 {term:"Bollinger %B",value:last===undefined||upper===null||lower===null||upper===lower?null:(last-lower)/(upper-lower)*100,words:last===undefined||upper===null||lower===null?"Not enough closed candles":last>upper?"Price above the upper band":last<lower?"Price below the lower band":"Price within the bands",historical}
 ];
}
