import {describe,expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {useMarketMoversReading,stateForMoverMode,applyMoverReading} from "./use-market-movers-reading";

import type {MarketMoversResult} from "../lib/market/alpaca-movers";
const verified={status:"ok",session:"regular",sessionDate:"2026-12-21"} as MarketMoversResult;
const failed={status:"unavailable",reason:"Temporary source failure"} as MarketMoversResult;
const regular={mode:"regular",result:verified,loading:false,error:null,checkedAt:100};
it("uses a new loading state when changing sessions, never a prior session's error or ranking",()=>{
 expect(stateForMoverMode(regular,"extended")).toEqual({mode:"extended",result:null,loading:true,error:null,checkedAt:0});
 expect(stateForMoverMode(regular,"regular")).toBe(regular);
});
it("retains same-mode last verified rows if refresh fails, with an explicit error",()=>{
 expect(applyMoverReading(regular,"regular",failed,200)).toEqual({...regular,error:"Temporary source failure",checkedAt:200});
 expect(applyMoverReading(regular,"extended",failed,200)).toMatchObject({mode:"extended",result:failed,error:"Temporary source failure"});
});
function Probe({afterHours=false,extended=false}:{afterHours?:boolean;extended?:boolean}){
 const {state,result,matchingWindows}=useMarketMoversReading(afterHours,extended,false);
 return <span>{state.loading?"loading":"loaded"}|{result===null?"no ranking":"ranking"}|{matchingWindows===null?"no windows":"windows"}</span>;
}
describe("market movers reading boundary",()=>{
 it("renders a neutral loading state for every session without browser polling",()=>{
  for(const props of [{},{afterHours:true},{extended:true}]){
   expect(renderToStaticMarkup(<Probe {...props}/>)).toBe("<span>loading|no ranking|no windows</span>");
  }
 });
});
