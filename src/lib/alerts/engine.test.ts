import {describe,it,expect,vi} from "vitest";
import {candidates,defaults,digestSlot,quiet,type Snapshot} from "./engine";
import {runAlerts} from "./cron";
import type {ExtendedRow} from "../market/extended-listings";
const now=new Date("2026-12-07T15:00:00Z");
const row=(symbol:string,change:number,dollarVolume=1000000,trades=200):ExtendedRow=>({symbol,name:symbol,change,gap:change,price:10,high:11,low:9,regularClose:9,volume:100000,dollarVolume,trades,firstBar:"2026-12-07T14:30:00Z",lastBar:"2026-12-07T14:30:00Z"});
const snapshot:Snapshot={version:1,phase:"regular",session:"2026-12-07",source:"Alpaca SIP",asOf:"2026-12-07T14:45:00Z",retrievedAt:now.toISOString(),symbolsWithTrades:5,total:5,coverage:1,status:"ok",rows:[row("NVDA",3),row("RUN",10),row("DROP",-10),row("THIN",50,999999),row("LOW",20,1000000,199)]};
describe("alert decisions",()=>{
 it("includes thresholds exactly, excludes thin runners and refuses stale data",()=>{
  const result=candidates(now,defaults,["NVDA"],[snapshot],[]);
  expect(result.map(r=>[r.kind,r.symbol])).toEqual([["watchlist-move","NVDA"]]);
  expect(candidates(now,defaults,["NVDA"],[{...snapshot,asOf:"2026-12-07T14:14:59Z"}],[])).toEqual([]);
 });
 it("tells you when a strong company falls 5% or more, once a day, and never calls it a buy",()=>{
  const snap={...snapshot,rows:[row("STRONGCO",-6.5,2000000),row("MILD",-2,2000000),row("WEAK",-7.5,2000000)]};
  const out=candidates(now,defaults,[],[snap],[],["STRONGCO","MILD"]);
  expect(out.map(a=>a.title)).toEqual(["STRONGCO fell 6.5% today"]);
  expect(out[0].body).toContain("not a signal to buy");
  expect(out[0].dedupe_key).toBe("strong-drop:STRONGCO:2026-12-07");
  expect(candidates(now,defaults,[],[snap],[],[]).map(a=>a.symbol)).not.toContain("STRONGCO");
  expect(candidates(now,defaults,[],[snap],[{symbol:"STRONGCO",kind:"runner",created_at:"2026-12-07T14:00:00Z",data:{},dedupe_key:"strong-drop:STRONGCO:2026-12-07"}],["STRONGCO"]).map(a=>a.symbol)).not.toContain("STRONGCO");
 });
 it("applies dedupe and cooldown",()=>{
  const r=candidates(now,defaults,["NVDA"],[snapshot],[])[0];
  expect(candidates(now,defaults,["NVDA"],[snapshot],[{...r,symbol:"NVDA",created_at:now.toISOString(),data:{change:3,session:"2026-12-07",phase:"regular"}}]).map(x=>x.symbol)).not.toContain("NVDA");
 });
 it("keeps funds, geared funds, penny stocks and thin stocks out of the movers summary",()=>{
  const t=new Date("2026-12-07T13:40:00Z"),big=(symbol:string,change:number,extra:Partial<ExtendedRow>={})=>({...row(symbol,change,6_000_000),...extra});
  const snap:Snapshot={...snapshot,phase:"pre-market",asOf:"2026-12-07T13:30:00Z",retrievedAt:t.toISOString(),rows:[big("GOOD",6),big("FUND",30,{etf:true}),big("GEAR",25,{name:"Direxion Daily Gold Miners Bull 3X Shares"}),big("PENNY",90,{price:0.63}),big("THIN",40,{dollarVolume:4_000_000})]};
  const digest=candidates(t,defaults,[],[snap],[]).find(a=>a.kind==="digest");
  expect(digest?.body).toContain("GOOD +6.00%");
  for(const name of ["FUND","GEAR","PENNY","THIN"])expect(digest?.body).not.toContain(name);
 });
 it("derives digest times from Eastern daylight saving",()=>{
  expect(digestSlot(new Date("2026-12-07T13:30:00Z"))).toMatchObject({kind:"pre-market"});
  expect(digestSlot(new Date("2027-07-06T12:30:00Z"))).toMatchObject({kind:"pre-market"});
  expect(digestSlot(new Date("2026-12-07T04:30:00Z"))).toMatchObject({kind:"overnight"});
  expect(quiet(new Date("2026-12-07T00:00:00Z"),defaults)).toBe(true);
  expect(quiet(now,defaults)).toBe(false);
 });
 it("runs cron with fake storage and service binding, without duplicate delivery",async()=>{
  const rows=new Map<string,Record<string,unknown>>();let sent=0;
  const env={SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_"+"x".repeat(25),RADAR_RESEARCH_OWNER_ID:"00000000-0000-4000-8000-000000000001",RADAR_NOTIFICATION_TOKEN:"a".repeat(64),TELEGRAM_BOT_TOKEN:"123:synthetic",TELEGRAM_CHAT_ID:"123"};
  const fetcher=vi.fn<typeof fetch>(async(input,init)=>{
   if(String(input).includes("api.telegram.org")){sent++;return Response.json({ok:true})}
   const p=JSON.parse(String(init?.body));
   if(p.p_action==="state")return Response.json({settings:null,watchlist:["NVDA"],history:[...rows.values()]});
   if(p.p_action==="insert"){const r=p.p_row;if(rows.has(r.dedupe_key))return Response.json({id:null});const id="00000000-0000-4000-8000-"+String(rows.size+1).padStart(12,"0");rows.set(r.dedupe_key,{...r,id,created_at:now.toISOString()});return Response.json({id})}
   if(p.p_action==="claim"){const r=[...rows.values()].find(r=>!r.claimed);if(!r)return Response.json(null);r.claimed=true;return Response.json(r)}
   if(p.p_action==="telegram-delivered")return Response.json({recorded:true});
   return new Response(null,{status:500});
  });
  const binding={fetch:vi.fn(async()=>Response.json(snapshot))};
  await runAlerts(now,env,binding,fetcher,()=>{});await runAlerts(now,env,binding,fetcher,()=>{});
  expect(rows.size).toBe(1);expect(sent).toBe(1);
 });
});
it("notifies a scheduled high-impact release once, not before the 30 minute window",()=>{
 const eventTime=new Date("2026-12-10T13:00:00Z");
 const event=candidates(eventTime,defaults,[],[],[]).find(r=>r.kind==="event");
 expect(event?.title).toBe("US inflation (CPI)");
 expect(candidates(new Date("2026-12-10T12:45:00Z"),defaults,[],[],[])).toEqual([]);
 if(!event)throw Error("Missing fixture event");
 expect(candidates(eventTime,defaults,[],[],[{symbol:null,kind:event.kind,created_at:eventTime.toISOString(),dedupe_key:event.dedupe_key,data:{}}])).toEqual([]);
});
