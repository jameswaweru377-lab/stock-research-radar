import {beforeEach,expect,it,vi} from "vitest";

vi.mock("./store",()=>({readRegularCatalog:vi.fn(async()=>({session:"2026-12-11",rows:[]}))}));
vi.mock("./ewom",()=>({readEwom:vi.fn(async()=>({version:2,asof:"2026-11-30",rows:{AAA:{score:90,industry:"x",signals:{}},BBB:{score:80,industry:"x",signals:{}},CCC:{score:null,industry:"x",signals:{}}}}))}));
import {readSince,refreshSince} from "./ewom-since";

type Obj={bytes:Uint8Array;etag:string};
function bucket(){
 const store=new Map<string,Obj>();let n=0;
 return {store,
  async head(k:string){const o=store.get(k);return o?{size:o.bytes.length,etag:o.etag}:null;},
  async get(k:string){const o=store.get(k);return o?{arrayBuffer:async()=>o.bytes.buffer.slice(o.bytes.byteOffset,o.bytes.byteOffset+o.bytes.byteLength)}:null;},
  async put(k:string,bytes:Uint8Array){store.set(k,{bytes,etag:"e"+(++n)});}};
}
const tickers={fetchedAt:"2026-12-10T00:00:00Z",map:{AAA:1111,BBB:2222}};
const subs=(cik:number,rows:[string,string,string][])=>({cik:String(cik),filings:{recent:{form:rows.map(()=>"8-K"),filingDate:rows.map(r=>r[0]),acceptanceDateTime:rows.map(r=>r[1]),items:rows.map(r=>r[2]),
 accessionNumber:rows.map((_,i)=>`000000${cik}-26-00000${i}`.slice(-20)),primaryDocument:rows.map(()=>"doc.htm")}}});
const feed=`<feed><entry><title>8-K - A Corp (0000001111) (Filer)</title><summary type="html">&lt;b&gt;Filed:&lt;/b&gt; 2026-12-14 &lt;b&gt;AccNo:&lt;/b&gt; 0000001111-26-000009 &lt;br&gt;Item 2.02: Results</summary><updated>2026-12-14T16:05:00-05:00</updated></entry></feed>`;

let calls:string[]=[];
const fetcher=vi.fn(async(input:RequestInfo|URL)=>{
 const url=String(input);calls.push(url);
 if(url.includes("data.alpaca.markets"))return new Response(JSON.stringify({bars:{
  AAA:[{t:"2026-11-28T05:00:00Z",c:100},{t:"2026-11-30T05:00:00Z",c:100},{t:"2026-12-01T05:00:00Z",c:85},{t:"2026-12-11T05:00:00Z",c:88}],
  BBB:[{t:"2026-11-30T05:00:00Z",c:50},{t:"2026-12-11T05:00:00Z",c:52}]},next_page_token:null}));
 if(url.includes("getcurrent"))return new Response(feed);
 if(url.includes("CIK0000001111"))return new Response(JSON.stringify(subs(1111,[["2026-12-14","2026-12-14T16:05:00.000Z","2.02,9.01"],["2026-11-20","2026-11-20T16:05:00.000Z","2.02"]])));
 if(url.includes("CIK0000002222"))return new Response(JSON.stringify(subs(2222,[["2026-12-03","2026-12-03T09:00:00.000Z","5.02"]])));
 return new Response("no",{status:404});
}) as unknown as typeof fetch;

beforeEach(()=>{calls=[];});
it("records price since the ranking date and results filed after it, for ranked stocks only",async()=>{
 const b=bucket();await b.put("momentum/sec-tickers-v1.json",new TextEncoder().encode(JSON.stringify(tickers)));
 const env={ALPACA_API_KEY:"k",ALPACA_API_SECRET:"s",SEC_USER_AGENT:"Radar test@example.com"};
 const now=new Date("2026-12-14T21:30:00Z");
 const stats=await refreshSince(env,b as never,now,fetcher);
 const file=(await readSince(b as never))!;
 expect(Object.keys(file.bySymbol).sort()).toEqual(["AAA","BBB"]);
 expect(file.priceSession).toBe("2026-12-11");
 expect(file.bySymbol.AAA).toMatchObject({base:100,worst:{day:"2026-12-01"}});
 expect(file.bySymbol.AAA.change).toBeCloseTo(-0.12,10);expect(file.bySymbol.AAA.worst!.change).toBeCloseTo(-0.15,10);
 expect(file.bySymbol.AAA.results.map(r=>r.date)).toEqual(["2026-12-14"]);
 expect(file.bySymbol.BBB.results).toEqual([]);
 expect(stats).toMatchObject({feed:1});
 // Second run in the same session: no new price requests, nothing re-checked within the 3-day sweep window.
 calls=[];
 await refreshSince(env,b as never,new Date("2026-12-14T21:45:00Z"),fetcher);
 expect(calls.some(u=>u.includes("alpaca"))).toBe(false);
 expect(calls.filter(u=>u.includes("submissions"))).toEqual([]);
});
it("works without SEC or Alpaca settings: nothing fetched, empty notes",async()=>{
 const b=bucket();calls=[];
 await refreshSince({},b as never,new Date("2026-12-14T21:30:00Z"),fetcher);
 expect(calls).toEqual([]);
 expect((await readSince(b as never))!.bySymbol.AAA.results).toEqual([]);
});
it("checks stocks that already fell 10%+ before the others",async()=>{
 const b=bucket();await b.put("momentum/sec-tickers-v1.json",new TextEncoder().encode(JSON.stringify(tickers)));
 const env={ALPACA_API_KEY:"k",ALPACA_API_SECRET:"s",SEC_USER_AGENT:"Radar test@example.com"};
 const seen:string[]=[];
 // BBB fell 20% in a day, AAA did not: with one sweep request, BBB is checked first despite the alphabet.
 const f=(async(input:RequestInfo|URL)=>{const url=String(input);seen.push(url);
  if(url.includes("data.alpaca.markets"))return new Response(JSON.stringify({bars:{AAA:[{t:"2026-11-30T05:00:00Z",c:100},{t:"2026-12-11T05:00:00Z",c:101}],BBB:[{t:"2026-11-30T05:00:00Z",c:50},{t:"2026-12-01T05:00:00Z",c:40}]},next_page_token:null}));
  if(url.includes("getcurrent"))return new Response("<feed></feed>");
  if(url.includes("submissions"))return new Response(JSON.stringify(subs(2222,[])));
  return new Response("no",{status:404});}) as unknown as typeof fetch;
 await refreshSince(env,b as never,new Date("2026-12-12T12:00:00Z"),f,1);
 expect(seen.filter(u=>u.includes("submissions"))).toEqual(["https://data.sec.gov/submissions/CIK0000002222.json"]);
});
