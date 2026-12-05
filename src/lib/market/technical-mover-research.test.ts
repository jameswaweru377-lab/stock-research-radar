import {expect,it} from "vitest";
import {detectMover,observeMoverOutcome,modeledCostBps,type MoverSignal} from "./technical-mover-research";
import {replayResearchPortfolio} from "./technical-portfolio-research";
import type {ChartBar} from "./chart-intervals";
const bars:ChartBar[]=Array.from({length:12},(_,i)=>{const p=100+i;return {timestamp:new Date(i*300000).toISOString(),open:p,high:p+1,low:p-.5,close:p+.5,volume:i===6?3000:1000};});
it("uses only closed candles to rank observed movers",()=>{
 const at=7*300000,a=detectMover("TEST",bars,0,at);
 expect(a).not.toBeNull();expect(a).toEqual(detectMover("TEST",bars.slice(0,7),0,at));
 expect(detectMover("TEST",bars.slice(1),0,at)).toBeNull();
});
const signal:MoverSignal={symbol:"TEST",at:7*300000,movePct:5,rankScore:5,setup:{direction:"bullish",stop:100,target:125,fast:true,profile:"liquid"}};
it("distinguishes no fill from missing evidence after a simulated fill",()=>{
 expect(observeMoverOutcome(signal,bars.filter((_,i)=>i!==7),3,12).status).toBe("not-filled");
 expect(observeMoverOutcome(signal,bars.filter((_,i)=>i!==8),3,12).status).toBe("unresolved");
 expect(observeMoverOutcome(signal,bars,3,12).status).toBe("closed");
});
it("does not report portfolio profitability with unresolved fills",()=>{
 const x=replayResearchPortfolio([signal],[{symbol:"TEST",bars:bars.filter((_,i)=>i!==8)}],3,12);
 expect(x.filled).toBe(1);expect(x.netReturnPct).toBeNull();expect(x.unresolved).toBe(1);
});
it("does not duplicate simultaneous positions and excludes unverified shorts",()=>{
 const x=replayResearchPortfolio([signal,signal,{...signal,setup:{...signal.setup,direction:"bearish"}}],[{symbol:"TEST",bars}],3,12);
 expect(x.filled).toBe(1);expect(x.closed).toBe(1);expect(x.netReturnPct).toBeGreaterThan(0);
 expect(modeledCostBps({spreadBps:20,slippageBps:10,feeBps:5})).toBe(25);
});

it("rejects invalid cost and horizon inputs",()=>{
 expect(observeMoverOutcome(signal,bars,0,12).status).toBe("unresolved");
 expect(observeMoverOutcome(signal,bars,3,-1).status).toBe("unresolved");
});
