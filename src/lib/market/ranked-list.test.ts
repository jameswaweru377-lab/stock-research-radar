import {expect,it} from "vitest";
import {parseRankedQuery,rankedPage,rankedIndustryLabel,topChanges} from "./ranked-list";
const row=(symbol:string,score:number,industry="Retail",change:number|null=0)=>({symbol,name:symbol+" Inc",score,industry,price:10,change,signals:{profitability:score/100},raw:{pe:100-score,revenue_growth:0.1,trend_12_1:0.2,op_margin_on_assets:0.1}});
const rows=[row("AAA",95),row("BBB",80,"Banking",3),row("CCC",60,"Retail",null),row("DDD",20,"Banking",-2)];
it("defaults safely and rejects odd input",()=>{
 expect(parseRankedQuery({})).toEqual({q:"",industry:"",min:0,sort:"score",dir:"desc",page:1,flagged:false,all:false});
 expect(parseRankedQuery({all:"1"}).all).toBe(true);
 expect(parseRankedQuery({flagged:"1",sort:"since"})).toMatchObject({flagged:true,sort:"since"});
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
it("shows only stocks with notes when asked, and sorts by change since the ranking date",()=>{
 const base={industry:"x",price:1,change:0,signals:{},raw:null};
 const since=(change:number|null,results=0)=>({base:1,baseDay:"2026-11-30",last:1,lastDay:"2026-12-11",change,worst:null,results:Array.from({length:results},()=>({date:"2026-12-09",accepted:"2026-12-09T16:05:00.000Z",form:"8-K",url:"https://www.sec.gov/x"})),checkedAt:null});
 const rows=[{...base,symbol:"A",name:"A",score:90,since:since(0.05)},{...base,symbol:"B",name:"B",score:80,since:since(-0.2)},{...base,symbol:"C",name:"C",score:70,since:since(0.01,1)},{...base,symbol:"D",name:"D",score:60,since:null}];
 const all=rankedPage(rows,parseRankedQuery({sort:"since",dir:"asc"}));
 expect(all.rows.map(r=>r.symbol)).toEqual(["B","C","A","D"]);
 expect(all.flagged).toBe(2);
 expect(rankedPage(rows,parseRankedQuery({flagged:"1"})).rows.map(r=>[r.symbol,r.position])).toEqual([["B",2],["C",3]]);
});

it("leaves out companies too small for the list unless asked",()=>{
 const base={industry:"x",price:1,change:0,signals:{},raw:null};
 const rows=[{...base,symbol:"A",name:"A",score:80,listed:true},{...base,symbol:"B",name:"B",score:95,listed:false}];
 const view=rankedPage(rows,parseRankedQuery({}));
 expect(view.rows.map(r=>r.symbol)).toEqual(["A"]);
 expect(view.smaller).toBe(1);
 expect(rankedPage(rows,parseRankedQuery({all:"1"})).rows.map(r=>[r.symbol,r.position])).toEqual([["A",1],["B",2]]); // best rank first: smaller companies come after the list
});

it("sorts by rank, not raw score, so the # column reads in order",()=>{
 const base={industry:"x",price:1,change:0,signals:{},raw:null};
 const rows=[{...base,symbol:"A",name:"A",score:99},{...base,symbol:"B",name:"B",score:97},{...base,symbol:"C",name:"C",score:98}];
 expect(rankedPage(rows,parseRankedQuery({})).rows.map(r=>r.position)).toEqual([1,2,3]);
 expect(rankedPage(rows,parseRankedQuery({sort:"score",dir:"asc"})).rows.map(r=>r.position)).toEqual([3,2,1]);
});

it("shortens petroleum only for display, without changing the source classification",()=>{expect(rankedIndustryLabel("Petroleum and Natural Gas")).toBe("Petroleum and Gas");for(const name of ["Electronic Equipment","Medical Equipment","Construction Materials","Construction"])expect(rankedIndustryLabel(name)).toBe(name);});

it("lists who entered and left the top, with where the leavers are now",()=>{
 expect(topChanges(rows,["AAA","CCC","ZZZ"],2)).toEqual({entered:[{symbol:"BBB",name:"BBB Inc",industry:"Banking",position:2}],left:[{symbol:"CCC",name:"CCC Inc",industry:"Retail",position:3}]});
 expect(topChanges(rows,["AAA","ZZZ"],2)?.left).toEqual([{symbol:"ZZZ",name:"ZZZ",industry:"",position:null}]);
 expect(topChanges(rows,undefined)).toBeNull();
});

it("reports changes only for explicit top selection, even when it has fewer names than the browse list",()=>{
 expect(topChanges(rows,["BBB","CCC"],20,["AAA","BBB"])).toEqual({
  entered:[{symbol:"AAA",name:"AAA Inc",industry:"Retail",position:1}],
  left:[{symbol:"CCC",name:"CCC Inc",industry:"Retail",position:3}],
 });
 expect(topChanges(rows,[],20,[])?.entered).toEqual([]);
});
