import {describe,expect,it,vi} from "vitest";
import {levelAlerts,markReached,parseLevels,MAX_LEVELS,type PriceLevel} from "./levels";
import {defaults,parseSettings,type Snapshot} from "./engine";
import {runAlerts} from "./cron";
import type {ExtendedRow} from "../market/extended-listings";

const now=new Date("2026-12-07T15:00:00Z");
const row=(symbol:string,price:number):ExtendedRow=>({symbol,name:symbol,change:1,gap:1,price,high:price,low:price,regularClose:price,volume:1000,dollarVolume:1e6,trades:300,firstBar:"2026-12-07T14:30:00Z",lastBar:"2026-12-07T14:45:00Z"});
const snapshot:Snapshot={version:1,phase:"regular",session:"2026-12-07",source:"Alpaca SIP",asOf:"2026-12-07T14:45:00Z",retrievedAt:now.toISOString(),symbolsWithTrades:2,total:2,coverage:1,status:"ok",rows:[row("NVDA",182.5),row("MU",95)]};

describe("your own price levels",()=>{
 it("accepts up to ten clean levels and refuses anything malformed",()=>{
  expect(parseLevels(undefined)).toEqual([]);
  expect(parseLevels([{symbol:"NVDA",price:180,direction:"above"},{symbol:"MU",price:90.123456,direction:"below",hit:"2026-12-01"}]))
   .toEqual([{symbol:"NVDA",price:180,direction:"above"},{symbol:"MU",price:90.1235,direction:"below",hit:"2026-12-01"}]);
  expect(parseLevels([{symbol:"nvda",price:180,direction:"above"}])).toBeNull();
  expect(parseLevels([{symbol:"NVDA",price:-1,direction:"above"}])).toBeNull();
  expect(parseLevels([{symbol:"NVDA",price:180,direction:"sideways"}])).toBeNull();
  expect(parseLevels(Array.from({length:MAX_LEVELS+1},()=>({symbol:"A",price:1,direction:"above"})))).toBeNull();
  expect(parseSettings({...defaults,levels:[{symbol:"NVDA",price:180,direction:"above"}]})?.levels).toHaveLength(1);
  expect(parseSettings({...defaults,levels:"NVDA"})).toBeNull();
  // Settings saved before levels existed still load, with no levels.
  const {levels:_,...older}=defaults;void _;
  expect(parseSettings(older)?.levels).toEqual([]);
 });
 it("fires once a fresh snapshot is at or beyond the level, and never for a reached level",()=>{
  const levels:PriceLevel[]=[{symbol:"NVDA",price:182.5,direction:"above"},{symbol:"MU",price:90,direction:"below"},{symbol:"MU",price:100,direction:"below",hit:"2026-12-01"},{symbol:"AAPL",price:1,direction:"above"}];
  const result=levelAlerts(levels,snapshot,[]);
  expect(result.reached).toEqual([0]);
  expect(result.alerts).toHaveLength(1);
  expect(result.alerts[0]).toMatchObject({kind:"watchlist-move",symbol:"NVDA",title:"NVDA at or above $182.50",url:"/stocks/NVDA",dedupe_key:"level:NVDA:above:182.5:2026-12-07"});
  expect(result.alerts[0].body).toContain("not a buy or sell instruction");
  expect(levelAlerts([{symbol:"MU",price:95,direction:"below"}],snapshot,[]).reached).toEqual([0]);
  expect(levelAlerts(levels,undefined,[])).toEqual({alerts:[],reached:[]});
  // Already sent this session: no second alert, but the level is still marked reached.
  const sent=levelAlerts(levels,snapshot,[{symbol:"NVDA",kind:"watchlist-move",created_at:now.toISOString(),data:{},dedupe_key:"level:NVDA:above:182.5:2026-12-07"}]);
  expect(sent).toEqual({alerts:[],reached:[0]});
  expect(markReached(levels,[0],"2026-12-07").map(l=>l.hit)).toEqual(["2026-12-07",undefined,"2026-12-01",undefined]);
 });
 it("sends the alert and marks the level reached in saved settings during the alert run",async()=>{
  const saved:unknown[]=[],inserted:string[]=[];
  const env={SUPABASE_URL:"https://abcdefghijklmnopqrst.supabase.co",SUPABASE_PUBLISHABLE_KEY:"sb_publishable_"+"x".repeat(25),RADAR_RESEARCH_OWNER_ID:"00000000-0000-4000-8000-000000000001",RADAR_NOTIFICATION_TOKEN:"a".repeat(64)};
  const settings={...defaults,watchlist:false,runners:false,momentum:false,events:false,digests:false,telegram:false,levels:[{symbol:"NVDA",price:180,direction:"above"}]};
  const fetcher=vi.fn<typeof fetch>(async(_input,init)=>{
   const p=JSON.parse(String(init?.body));
   if(p.p_action==="state")return Response.json({settings,watchlist:[],history:[]});
   if(p.p_action==="insert"){inserted.push(p.p_row.dedupe_key);return Response.json({id:"00000000-0000-4000-8000-000000000009"});}
   if(p.p_action==="save-settings"){saved.push(p.p_data);return Response.json({saved:true});}
   if(p.p_action==="claim")return Response.json(null);
   return new Response(null,{status:500});
  });
  await runAlerts(now,env,{fetch:vi.fn(async()=>Response.json(snapshot))},fetcher,()=>{});
  expect(inserted).toEqual(["level:NVDA:above:180:2026-12-07"]);
  expect(saved).toHaveLength(1);
  expect((saved[0] as {levels:PriceLevel[]}).levels).toEqual([{symbol:"NVDA",price:180,direction:"above",hit:"2026-12-07"}]);
 });
});
