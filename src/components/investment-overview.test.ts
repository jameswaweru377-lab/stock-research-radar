import {describe,it,expect} from "vitest";
import {investmentHistory} from "./investment-overview";
describe("actual investment history",()=>{
 it("only charts recorded values in one currency, sorted and deduplicated",()=>{
 const row=(date:string,value:number|null,currency:string)=>({retrieved_at_utc:date,portfolio_value:value,currency});
 const rows=[row("2026-11-29T10:00:00Z",120,"KES"),row("2026-11-28T10:00:00Z",100,"KES"),row("2026-11-29T10:00:00Z",125,"KES"),row("2026-11-30",null,"KES"),row("2026-11-30",99,"USD"),row("invalid",5,"KES")];
 expect(investmentHistory(rows,"KES")).toEqual([{date:"2026-11-28T10:00:00.000Z",value:100},{date:"2026-11-29T10:00:00.000Z",value:125}]);
 });
});
