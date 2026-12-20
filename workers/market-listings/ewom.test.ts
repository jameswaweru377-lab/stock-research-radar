import {expect,it} from "vitest";
import {belowAverageNow,ewomFor,ewomList,listFromStore,type EwomFile} from "./ewom";
const file:EwomFile={version:1,asof:"2026-11-30",month:"2026-11",generatedAt:"",stocks:3,tier:"Supported by our data",test:{},signalLabels:{},forward:{},
 rows:{AAA:{score:40,focused:null,industry:"Banking",signals:{}},BBB:{score:90,focused:null,industry:"Retail",signals:{}},CCC:{score:null,focused:null,industry:"Retail",signals:{}}}};
it("lists ranked stocks best first with names and last close, skipping unranked",()=>{
 const out=ewomList(file,{session:"2026-12-09",rows:[{symbol:"BBB",name:"Bee Corp",session:{close:12,change:1.5}}]});
 expect(out.rows.map(r=>r.symbol)).toEqual(["BBB","AAA"]);
 expect(out.rows[0]).toMatchObject({name:"Bee Corp",price:12,change:1.5});
 expect(out.rows[1]).toMatchObject({name:"AAA",price:null});
 expect(out.session).toBe("2026-12-09");
});
it("follows the published v3 order and puts smaller companies after, not listed",()=>{
 const v3:EwomFile={...file,order:["AAA"],rows:{...file.rows,AAA:{...file.rows.AAA,cap:3e9},BBB:{...file.rows.BBB,cap:1e9}}};
 const out=ewomList(v3,null);
 expect(out.rows.map(r=>[r.symbol,r.listed,r.cap])).toEqual([["AAA",true,3e9],["BBB",false,1e9]]);
 expect((out as Record<string,unknown>).order).toBeUndefined();
});
it("passes on which companies sit below their 10-month average",()=>{
 const g:EwomFile={...file,order:["BBB","AAA"],rows:{...file.rows,AAA:{...file.rows.AAA,below_average:true},BBB:{...file.rows.BBB,below_average:false}}};
 expect(ewomList(g,null).rows.map(r=>[r.symbol,r.belowAverage])).toEqual([["BBB",false],["AAA",true]]);
 expect(ewomList(file,null).rows.every(r=>r.belowAverage===false)).toBe(true);
});
it("warns live when the latest close is under the 10-month average, without changing the order",()=>{
 const since=(change:number|null)=>({base:100,baseDay:"2026-11-30",last:null,lastDay:null,change,worst:null,results:[],checkedAt:null});
 const row={score:90,industry:"x",signals:{},avg9_ratio:0.95,below_average:false};
 expect(belowAverageNow(row,since(-0.08))).toBe(true);   // 0.92 < 0.95
 expect(belowAverageNow(row,since(-0.02))).toBe(false);  // 0.98 >= 0.95
 expect(belowAverageNow(row,since(null))).toBe(false);   // no newer close: month-end answer
 expect(belowAverageNow({...row,below_average:true},null)).toBe(true);
 expect(belowAverageNow({score:1,industry:"x",signals:{}},since(-0.5))).toBe(false); // no ratio published yet
});
it("lists every ranked stock when no order is published",()=>{
 expect(ewomList(file,null).rows.every(r=>r.listed)).toBe(true);
});
it("returns one stock's row without the others",()=>{
 const one=ewomFor(file,"AAA") as Record<string,unknown>;
 expect(one.row).toMatchObject({score:40});expect(one.rows).toBeUndefined();
});

function fakeBucket(){
 const files=new Map<string,{bytes:Uint8Array;meta:Record<string,string>}>();
 return {files,
  head:async(k:string)=>{const f=files.get(k);return f?{etag:"e",size:f.bytes.length,customMetadata:f.meta}:null},
  get:async(k:string)=>{const f=files.get(k);return f?{etag:"e",size:f.bytes.length,arrayBuffer:async()=>f.bytes.buffer.slice(0) as ArrayBuffer}:null},
  put:async(k:string,bytes:Uint8Array,o:{customMetadata:Record<string,string>})=>{files.set(k,{bytes,meta:o.customMetadata});return {etag:"e",size:bytes.length}}};
}
it("rebuilds the list once, then reads the saved copy while its inputs are unchanged",async()=>{
 const bucket=fakeBucket();let builds=0;
 const build=async()=>{builds++;return {session:"2026-12-17",rows:[1]}};
 await listFromStore(bucket,"k","a",build,d=>!!d.session);
 expect(await listFromStore(bucket,"k","a",build,d=>!!d.session)).toEqual({session:"2026-12-17",rows:[1]});
 expect(builds).toBe(1);
 await listFromStore(bucket,"k","b",build,d=>!!d.session); // an input changed
 expect(builds).toBe(2);
});
it("does not save a list that has no catalog behind it",async()=>{
 const bucket=fakeBucket();
 await listFromStore(bucket,"k","a",async()=>({session:null,rows:[]}),d=>!!d.session);
 expect(bucket.files.size).toBe(0);
});

it("exposes the short selection separately and preserves full score ordering of tied display values in browse",()=>{
 const full={...file,order:["MAIN"],selectedTop:["MAIN"],scoreOrder:["ZZZ","AAA","MAIN"],rows:{
  MAIN:{...file.rows.AAA,score:33},AAA:{...file.rows.AAA,score:73},ZZZ:{...file.rows.AAA,score:73},
 }};
 const out=ewomList(full,null);
 expect(out.rows.map(r=>[r.symbol,r.listed,r.score])).toEqual([["MAIN",true,33],["ZZZ",false,73],["AAA",false,73]]);
 expect(out.selectedTop).toEqual(["MAIN"]);
 const empty=ewomList({...full,order:[],selectedTop:[]},null);
 expect(empty.rows.every(r=>!r.listed)).toBe(true);
 expect(empty.selectedTop).toEqual([]);
});
