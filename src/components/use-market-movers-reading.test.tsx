import {describe,expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {useMarketMoversReading} from "./use-market-movers-reading";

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
