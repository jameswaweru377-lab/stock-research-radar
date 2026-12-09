import {sma,ema,rsi,bollinger,macd} from "../market/chart-tools";
import type {ChartBar} from "../market/chart-intervals";
export type IndicatorReading={term:string;value:number|null;words:string;historical:string};
const historical="Not measured yet for this exact reading and next-hour outcome.";
export function indicatorReadings(bars:readonly ChartBar[]):IndicatorReading[]{
 const values=bars.map(b=>b.close),last=values.at(-1);
 const get=(v:(number|null)[])=>v.at(-1)??null;
 const avg=(term:string,minutes:number,value:number|null):IndicatorReading=>({term,value,words:value===null||last===undefined?"Not enough minutes yet":last>value?"Price is above its "+minutes+"-minute average":last<value?"Price is below its "+minutes+"-minute average":"Price is at its "+minutes+"-minute average",historical});
 const strength=get(rsi(values)),bands=bollinger(values),upper=get(bands.upper),lower=get(bands.lower),hist=get(macd(values).histogram);
 return [
 avg("SMA 20",20,get(sma(values,20))),avg("EMA 20",20,get(ema(values,20))),avg("EMA 50",50,get(ema(values,50))),
 {term:"RSI 14",value:strength,words:strength===null?"Not enough minutes yet":strength>=70?"Buyers very strong lately (70+ is called “overbought”)":strength<=30?"Sellers very strong lately (30 or less is called “oversold”)":strength>=55?"Buyers a bit stronger lately":strength<=45?"Sellers a bit stronger lately":"Buyers and sellers balanced",historical},
 {term:"MACD histogram",value:hist,words:hist===null?"Not enough minutes yet":hist>0?"Short-term push is upward":hist<0?"Short-term push is downward":"No short-term push",historical},
 {term:"Bollinger %B",value:last===undefined||upper===null||lower===null||upper===lower?null:(last-lower)/(upper-lower)*100,words:last===undefined||upper===null||lower===null?"Not enough minutes yet":last>upper?"Price above its usual range (upper band)":last<lower?"Price below its usual range (lower band)":"Price inside its usual range",historical}
 ];
}
