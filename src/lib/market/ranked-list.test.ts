import {expect,it} from "vitest";
import {parseRankedQuery,rankedPage} from "./ranked-list";
const row=(symbol:string,score:number,industry="Retail",change:number|null=0)=>({symbol,name:symbol+" Inc",score,industry,price:10,change,signals:{profitability:score/100},raw:{pe:100-score,revenue_growth:0.1,trend_12_1:0.2,op_margin_on_assets:0.1}});
const rows=[row("AAA",95),row("BBB",80,"Banking",3),row("CCC",60,"Retail",null),row("DDD",20,"Banking",-2)];
it("defaults safely and rejects odd input",()=>{
 expect(parseRankedQuery({})).toEqual({q:"",industry:"",min:0,sort:"score",dir:"desc",page:1});
 expect(parseRankedQuery({sort:"evil",min:"33",page:"-2",dir:"x"})).toMatchObject({sort:"score",min:0,page:1,dir:"desc"});
});
it("filters, sorts and keeps the overall rank number",()=>{
 const p=rankedPage(rows,parseRankedQuery({industry:"Banking"}));
 expect(p.rows.map(r=>[r.symbol,r.position])).toEqual([["BBB",2],["DDD",4]]);
 expect(rankedPage(rows,parseRankedQuery({min:"70"})).matches).toBe(2);
 expect(rankedPage(rows,parseRankedQuery({sort:"change"})).rows.map(r=>r.symbol)).toEqual(["BBB","AAA","DDD","CCC"]);
 expect(rankedPage(rows,parseRankedQuery({q:"cc"})).rows.map(r=>r.symbol)).toEqual(["CCC"]);
 expect(rankedPage(rows,parseRankedQuery({})).industries).toEqual(["Banking","Retail"]);
 expect(rankedPage(rows,parseRankedQuery({sort:"pe",dir:"asc"})).rows.map(r=>r.symbol)).toEqual(["AAA","BBB","CCC","DDD"]);
});
