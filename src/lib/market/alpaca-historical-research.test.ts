import { describe, it, expect, vi } from 'vitest';
import { buildHistoricalWindow, normalizeHistoricalResearch, fetchAlpacaHistoricalResearch, createHistoricalResearchLoader, parseHistoricalQuery, type HistoricalQuery } from './alpaca-historical-research';

const env={RADAR_PRIVATE_SITE_ENABLED:'true',ALPACA_HISTORY_ENABLED:'true',ALPACA_RESEARCH_HISTORY_ENABLED:'true',ALPACA_API_KEY:'test-key',ALPACA_API_SECRET:'test-secret'};
const now=new Date('2026-11-30T21:01:00Z');
const query:HistoricalQuery={symbol:'AAPL',kind:'bars',session:'regular',date:'2026-11-30',feed:'sip'};
const bar=(t:string)=>({t,o:100,h:103,l:99,c:102,v:1000,vw:101,n:20});
const data=(rows:unknown[]=[],token:string|null=null)=>({symbol:'AAPL',bars:rows,next_page_token:token});

describe('bounded historical Alpaca research',()=>{
 it('builds a delayed, completed-window query in New York time even during DST',()=>{
  const w=buildHistoricalWindow(query,now)!;
  expect(w.start).toBe('2026-11-30T14:30:00.000Z');
  expect(w.endExclusive).toBe('2026-11-30T20:45:00.000Z');
  expect(w.completeSession).toBe(false);
  expect(buildHistoricalWindow({...query,date:'2026-11-27',session:'after-hours'},now)).toMatchObject({start:'2026-11-27T18:00:00.000Z',endExclusive:'2026-11-27T22:00:00.000Z',completeSession:true});
  expect(buildHistoricalWindow({...query,date:'2026-07-01',session:'pre-market'},new Date('2026-07-02T00:00:00Z'))).toMatchObject({start:'2026-07-01T08:00:00.000Z',endExclusive:'2026-07-01T13:30:00.000Z'});
  expect(buildHistoricalWindow({...query,date:'2026-11-27'},now)?.endExclusive).toBe('2026-11-27T18:00:00.000Z');
 });
 it('refuses future, weekend, holiday, invalid, excessive, and not-yet-historical windows',()=>{
  for(const date of ['2026-12-01','2026-11-29','2026-11-26','2026-11-31','2026-10-01'])expect(buildHistoricalWindow({...query,date},now)).toBeNull();
  expect(buildHistoricalWindow({...query,session:'after-hours'},now)).toBeNull();
  expect(buildHistoricalWindow(query,new Date('2026-11-30T14:45:00Z'))).toBeNull();
 });
 it('strictly accepts only documented user selections',()=>{
  const params=new URLSearchParams(query);
  expect(parseHistoricalQuery(params)).toEqual(query);
  for(const [key,value] of [['feed','boats'],['kind','latest'],['session','overnight'],['symbol','AAPL,MSFT'],['date','2026-02-30']]){
   const p=new URLSearchParams(params);p.set(key,value);expect(parseHistoricalQuery(p)).toBeNull();
  }
  const dup=new URLSearchParams(params);dup.append('symbol','MSFT');expect(parseHistoricalQuery(dup)).toBeNull();
 });
 it('validates price, completed intervals, time window and issuer; suppresses conflicting bars',()=>{
  const w=buildHistoricalWindow(query,now)!;
  const result=normalizeHistoricalResearch(data([bar('2026-11-30T14:30:00Z'),bar('2026-11-30T14:35:00Z'),{...bar('2026-11-30T14:35:00Z'),v:999},bar('2026-11-30T20:45:00Z'),{...bar('2026-11-30T15:00:00Z'),h:50}], 'remaining'),query,w,now);
  expect(result.status).toBe('partial');expect(result.rows).toEqual([{kind:'bars',asOf:'2026-11-30T14:30:00Z',open:100,high:103,low:99,close:102,volume:1000,vwap:101,tradeCount:20}]);
  expect(result.hasMore).toBe(true);
  expect(normalizeHistoricalResearch({...data(),symbol:'MSFT'},query,w,now).status).toBe('unavailable');
  expect(normalizeHistoricalResearch(data([bar('2026-11-30T14:35:00Z')]),query,w,now).status).toBe('partial');
 });
 it('preserves tick observations, quote sizes, exact timestamps and sample-only status without fabricating spread',()=>{
  const q={...query,kind:'quotes' as const};const w=buildHistoricalWindow(q,now)!;
  const quote={t:'2026-11-30T14:35:00.123456789Z',bp:100,ap:99,bs:5,as:10,bx:'V',ax:'V'};
  const result=normalizeHistoricalResearch({symbol:'AAPL',quotes:[quote,{...quote,bp:99,ap:100}],next_page_token:null},q,w,now);
  expect(result.rows).toHaveLength(2);expect(result.rows[0]).toMatchObject({kind:'quotes',asOf:quote.t,spread:null,bidSize:5,askSize:10});
  expect(result.rows[1]).toMatchObject({kind:'quotes',spread:1});
  const t={...query,kind:'trades' as const,feed:'iex' as const};
  const ticks=normalizeHistoricalResearch({symbol:'AAPL',trades:[{t:quote.t,p:101,s:20,x:'V',c:['@'],i:7}],next_page_token:null},t,w,now);
  expect(ticks.rows[0]).toMatchObject({kind:'trades',asOf:quote.t,price:101,size:20,exchange:'V',conditions:['@'],tradeId:'7'});
  expect(ticks.feed).toBe('iex');
 });
 it('uses one explicit bounded historical URL, rejects denied/oversized results, never retries',async()=>{
  const fetcher=vi.fn(async()=>Response.json(data([bar('2026-11-30T14:30:00Z')])));
  expect((await fetchAlpacaHistoricalResearch(query,{env,fetcher,now,clock:()=>now})).rows).toHaveLength(1);
  expect(fetcher).toHaveBeenCalledTimes(1);
  const [url,init]=fetcher.mock.calls[0] as unknown as [URL,RequestInit];
  expect(url.pathname).toBe('/v2/stocks/AAPL/bars');
  expect(Object.fromEntries(url.searchParams)).toMatchObject({feed:'sip',start:'2026-11-30T14:30:00.000Z',end:'2026-11-30T20:44:59.999999999Z',limit:'100',timeframe:'5Min',adjustment:'raw',currency:'USD',asof:'-',sort:'asc'});
  expect(init).toMatchObject({cache:'no-store',redirect:'manual'});
  expect((await fetchAlpacaHistoricalResearch(query,{env:{...env,ALPACA_RESEARCH_HISTORY_ENABLED:'false'},fetcher,now})).status).toBe('disabled');
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect((await fetchAlpacaHistoricalResearch(query,{env,fetcher:vi.fn(async()=>new Response('forbidden',{status:403})),now})).status).toBe('unavailable');
  expect((await fetchAlpacaHistoricalResearch(query,{env,fetcher:vi.fn(async()=>new Response(' '.repeat(256001),{headers:{'content-type':'application/json'}})),now})).status).toBe('unavailable');
 });
 it('coalesces identical in-flight requests, caches failures and successes and applies a cooldown across kinds',async()=>{
  let time=now;const fetcher=vi.fn(async()=>Response.json(data([bar('2026-11-30T14:30:00Z')])));
  const load=createHistoricalResearchLoader({env,fetcher,clock:()=>time});
  await Promise.all([load(query),load(query)]);expect(fetcher).toHaveBeenCalledTimes(1);
  await load(query);expect(fetcher).toHaveBeenCalledTimes(1);
  expect((await load({...query,kind:'trades'})).status).toBe('unavailable');expect(fetcher).toHaveBeenCalledTimes(1);
  time=new Date(time.valueOf()+6000);await load({...query,kind:'trades'});expect(fetcher).toHaveBeenCalledTimes(2);
  time=new Date(time.valueOf()+6000);await load({...query,kind:'trades'});await load({...query,kind:'quotes'});expect(fetcher).toHaveBeenCalledTimes(2);
 });
});
