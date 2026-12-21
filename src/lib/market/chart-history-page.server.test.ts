import {expect,it} from "vitest";
import {boundedChartJson} from "./chart-history-page.server";
it("rejects non-object provider payloads before chart fields are accessed",async()=>{
 for(const value of [null,[],1,"bad"]){
  await expect(boundedChartJson(Response.json(value))).rejects.toMatchObject({status:502});
 }
 expect(await boundedChartJson(Response.json({bars:null}))).toEqual({bars:null});
});
it("preserves the chart history oversized upstream error status",async()=>{
 await expect(boundedChartJson(new Response("{}"),1)).rejects.toMatchObject({status:502,message:"Oversized chart history response."});
});
