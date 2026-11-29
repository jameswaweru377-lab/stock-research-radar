import {expect,it} from "vitest";
import {priceReplay} from "./price-replay";
import type {PerformanceEvidence} from "./types";
function series(symbol:string,slope:number){
 const points=[];let date=new Date("2025-01-01");
 while(points.length<120){if(date.getUTCDay()!==0&&date.getUTCDay()!==6)points.push({date:date.toISOString().slice(0,10),close:100+slope*points.length});date=new Date(date.valueOf()+86400000);}
 return {symbol,status:"ok",source:"Alpaca IEX daily",adjustmentMethod:"split",asOf:points.at(-1)!.date,points} as PerformanceEvidence;
}
it("measures only future, non-overlapping matched sessions",()=>{
 const a=series("AAPL",2),b=series("SPY",1);
 const result=priceReplay(a,b);
 expect(result.status).toBe("descriptive");expect(result.signals).toBe(2);expect(result.from).toBe(b.points[64].date);expect(result.to).toBe(b.points[106].date);
 expect(priceReplay({...a,source:"unavailable"} as PerformanceEvidence,b).status).toBe("unavailable");
});
it("does not invent outcomes when the fixed rule never triggers",()=>expect(priceReplay(series("AAPL",0),series("SPY",1)).status).toBe("no-signals"));
