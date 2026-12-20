import {expect,it,vi} from "vitest";

const syms=Array.from({length:45},(_,i)=>"S"+String(i).padStart(2,"0"));
const full=()=>({asof:"2026-11-30",order:syms.slice(),selectedTop:syms.slice(0,20) as string[]|undefined,
 rows:Object.fromEntries(syms.map((s,i)=>[s,{score:100-i,industryKey:s as string|null}]))});
let ewom=full();
vi.mock("./ewom",async importOriginal=>({...await importOriginal<typeof import("./ewom")>(),readEwom:vi.fn(async()=>ewom)}));
vi.mock("./ewom-since",()=>({readSince:vi.fn(async()=>({asof:"2026-11-30",priceSession:"2026-12-11",bySymbol:Object.fromEntries(syms.map(s=>[s,{last:110,lastDay:"2026-12-11"}]))}))}));
import {readTrack,refreshTrack} from "./ranked-track";

function bucket(){
 const store=new Map<string,{bytes:Uint8Array;etag:string}>();let n=0;
 return {store,
  async head(k:string){const o=store.get(k);return o?{size:o.bytes.length,etag:o.etag}:null;},
  async get(k:string){const o=store.get(k);return o?{arrayBuffer:async()=>o.bytes.buffer.slice(o.bytes.byteOffset,o.bytes.byteOffset+o.bytes.byteLength)}:null;},
  async put(k:string,bytes:Uint8Array){store.set(k,{bytes,etag:"e"+(++n)});}};
}
const bar=(t:string,c:number)=>({t:t+"T05:00:00Z",o:c,h:c,l:c,c,v:1e6});
let staleSymbols=new Set<string>();
const fetcher=vi.fn(async(input:RequestInfo|URL)=>{
 const url=new URL(String(input)),list=url.searchParams.get("symbols")!.split(","),end=url.searchParams.get("end")!;
 const price=(s:string)=>s==="SPY"?(end>="2026-12-31"?520:end>="2026-12-11"?510:500):end>="2026-12-31"?105:100;
 return new Response(JSON.stringify({bars:Object.fromEntries(list.map(s=>[s,[bar("2026-11-27",s==="SPY"?499:99),...(staleSymbols.has(s)?[]:[bar(end,price(s))])]])),next_page_token:null}));
}) as unknown as typeof fetch;

it("starts at the ranking, adds the month to date, then closes the month when a new ranking arrives",async()=>{
 const b=bucket(),env={ALPACA_API_KEY:"k",ALPACA_API_SECRET:"s"};
 const first=await refreshTrack(env as never,b as never,new Date("2026-12-14T21:30:00Z"),fetcher);
 expect(first?.asof).toBe("2026-11-30");
 let t=(await readTrack(b as never))!;
 expect(t.current.holdings.map(h=>h.symbol)).toEqual(syms.slice(0,20));
 expect(t.current.spyBase).toBe(500);
 expect(t.current.mtd.asOf).toBe("2026-12-11");
 expect(t.current.mtd.gross).toBeCloseTo(0.10,10); // 100 → 110 from the since-rank prices
 expect(t.current.mtd.spy).toBeCloseTo(0.02,10);
 // Same day again: nothing to write.
 const etag=b.store.get("ewom/track-v1.json")!.etag;
 await refreshTrack(env as never,b as never,new Date("2026-12-14T21:45:00Z"),fetcher);
 expect(b.store.get("ewom/track-v1.json")!.etag).toBe(etag);
 // New ranking on 31 Dec where S00 dropped to the bottom (rank 45: sold).
 ewom.asof="2026-12-31";ewom.order=[...syms.slice(1),syms[0]];ewom.selectedTop=ewom.order.slice(0,20);ewom.rows.S00.score=0;
 await refreshTrack(env as never,b as never,new Date("2027-01-03T08:00:00Z"),fetcher);
 t=(await readTrack(b as never))!;
 expect(t.periods).toHaveLength(1);
 expect(t.periods[0].gross).toBeCloseTo(0.05,10);
 expect(t.periods[0].spy).toBeCloseTo(0.04,10);
 expect(t.current.asof).toBe("2026-12-31");
 expect(t.current.sold).toEqual(["S00"]);expect(t.current.bought).toEqual(["S20"]);
});

it("waits for policy metadata, preserves prior periods, and starts a capped short book only at a new ranking",async()=>{
 const b=bucket(),env={ALPACA_API_KEY:"k",ALPACA_API_SECRET:"s"},key="ewom/track-v1.json";
 ewom=full();ewom.selectedTop=undefined;
 expect(await refreshTrack(env as never,b as never,new Date("2026-12-14T22:00:00Z"),fetcher)).toBeNull();
 const prior={from:"2026-10-30",to:"2026-11-30",holdings:["S00"],bought:["S00"],sold:[],cost:0.001,gross:0.07,net:0.069,spy:0.03,returns:{S00:0.07}};
 const priorTrack={version:1,startedAt:prior.from,method:"Legacy",updatedAt:"2026-12-01T00:00:00Z",periods:[prior],
  current:{asof:prior.to,holdings:syms.slice(0,20).map(symbol=>({symbol,base:100})),bought:[],sold:[],cost:0.001,spyBase:500,
   mtd:{asOf:null,gross:null,net:null,spy:null,priced:0}}};
 await b.put(key,new TextEncoder().encode(JSON.stringify(priorTrack)));
 await refreshTrack(env as never,b as never,new Date("2026-12-14T22:00:00Z"),fetcher);
 expect((await readTrack(b as never))?.current.mtd.gross).toBeCloseTo(0.10);
 ewom.selectedTop=syms.slice(0,3);
 for (const s of syms)ewom.rows[s].industryKey=s==="S00"?null:"same-industry";
 await refreshTrack(env as never,b as never,new Date("2026-12-15T22:00:00Z"),fetcher);
 // A same-month backfill can correct the browse ranking, not past positions.
 expect((await readTrack(b as never))?.current.holdings).toHaveLength(20);
 ewom.asof="2026-12-31";ewom.selectedTop=syms.slice(1,4);
 const result=await refreshTrack(env as never,b as never,new Date("2027-01-03T08:00:00Z"),fetcher);
 expect(result?.asof).toBe("2026-12-31");
 const t=(await readTrack(b as never))!;
 expect(t.industryPolicyFrom).toBe("2026-12-31");
 expect(t.periods[0]).toEqual(prior);
 expect(t.periods[1].gross).toBeCloseTo(0.05);
 expect(t.current.holdings.map(h=>h.symbol)).toEqual(syms.slice(1,4));
});

it("does not substitute the last stale close for a missing capped terminal mark",async()=>{
 const b=bucket(),env={ALPACA_API_KEY:"k",ALPACA_API_SECRET:"s"};
 ewom=full();
 await refreshTrack(env as never,b as never,new Date("2026-12-14T22:00:00Z"),fetcher);
 ewom.asof="2026-12-31";
 staleSymbols=new Set(["S00"]);
 try{
  const result=await refreshTrack(env as never,b as never,new Date("2027-01-03T08:00:00Z"),fetcher);
  expect(result?.totals).toMatchObject({portfolio:null,spy:null,matchedPeriods:0});
  const track=(await readTrack(b as never))!;
  expect(track.periods[0]).toMatchObject({net:null,gross:null,returns:{S00:null}});
  expect(track.current.holdings.find(h=>h.symbol==="S00")?.base).toBeNull();
 }finally{staleSymbols.clear();}
});
