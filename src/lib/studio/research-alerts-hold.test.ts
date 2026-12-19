import {expect,it} from "vitest";
import {observeResearchSnapshot,readResearchAlerts,setResearchAlertsEnabled} from "./research-alerts";
const at=Date.parse("2026-11-28T16:00:00Z"),time=(m:number)=>new Date(at+m*60_000).toISOString();
function snapshot(m:number,regime="Bullish trend",review=false){
 const p=(symbol:string)=>({symbol,status:"ok",asOf:"2026-11-27",retrievedAt:time(m),latestClose:100,adjustmentMethod:"split"});
 return {generatedAt:time(m),liveExecution:false,market:{benchmark:"SPY",regime,performance:p("SPY")},
  companies:[{symbol:"NVDA",status:review?"under-review":"researched",score:review?null:80,performance:p("NVDA"),fundamentals:p("NVDA")}],
  news:{status:"ok",retrievedAt:time(m),items:[]}};
}
function run(steps:[number,string,boolean][]){
 const map=new Map<string,string>(),disk={getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);}};
 setResearchAlertsEnabled(true,disk);
 for(const [m,regime,review] of steps)observeResearchSnapshot(snapshot(m,regime,review),new Date(at+m*60_000),disk);
 return readResearchAlerts(disk).alerts.map(a=>a.kind).sort();
}
it("says nothing about a change that goes back within 20 minutes",()=>{
 expect(run([[0,"Bullish trend",false],[10,"Sideways market",true],[20,"Bullish trend",false],[50,"Bullish trend",false]])).toEqual([]);
});
it("lists a change once it has held for 20 minutes, and only once",()=>{
 expect(run([[0,"Bullish trend",false],[10,"Sideways market",true],[30,"Sideways market",true],[60,"Sideways market",true]])).toEqual(["ranking","regime"]);
});
