import {expect,it,vi} from 'vitest';
vi.mock('next/cache',()=>({unstable_cache:<A extends unknown[],R>(fn:(...a:A)=>Promise<R>)=>fn}));
import {fetchProvider,cachedSource} from './free-provider-server';
import {parseRecommendations} from './free-provider-data';
const env={RADAR_PRIVATE_SITE_ENABLED:'true',RADAR_FINNHUB_ENABLED:'true',FINNHUB_API_KEY:'example_test_key'};
it('does not call a paid or external endpoint without private opt-in and an atomic permit',async()=>{
 const fetcher=vi.fn();const reserve=vi.fn(async()=>false);
 expect(await fetchProvider('finnhub','AAPL',parseRecommendations,{},fetcher,reserve)).toEqual({status:'disabled',data:[],reason:'disabled'});expect(reserve).not.toHaveBeenCalled();
 expect(await fetchProvider('finnhub','AAPL',parseRecommendations,env,fetcher,reserve)).toEqual({status:'unavailable',data:[],reason:'quota'});expect(fetcher).not.toHaveBeenCalled();
});
it('keeps Finnhub credentials out of URLs and refuses quota response as data',async()=>{
 const fetcher=vi.fn<typeof fetch>(async()=>Response.json({error:'quota exceeded'},{status:429}));const reserve=vi.fn(async()=>true);
 const result=await fetchProvider('finnhub','AAPL',parseRecommendations,env,fetcher,reserve);
 expect(result.status).toBe('unavailable');expect(fetcher).toHaveBeenCalledWith(expect.any(URL),expect.objectContaining({headers:{Accept:'application/json','X-Finnhub-Token':env.FINNHUB_API_KEY},redirect:'manual'}));
 expect(String(fetcher.mock.calls[0][0])).not.toContain(env.FINNHUB_API_KEY);
 expect(reserve).toHaveBeenCalledOnce();
});

it('says why Finnhub gave no ratings',async()=>{
 const reserve=vi.fn(async()=>true),json=(body:unknown,status=200)=>vi.fn<typeof fetch>(async()=>Response.json(body,{status}));
 expect((await fetchProvider('finnhub','AAPL',parseRecommendations,env,json([]),reserve)).reason).toBe('none');
 expect((await fetchProvider('finnhub','AAPL',parseRecommendations,env,json({error:'bad'}),reserve)).reason).toBe('format');
 expect((await fetchProvider('finnhub','AAPL',parseRecommendations,env,json({error:'limit'},429),reserve)).reason).toBe('provider');
 const ok=await fetchProvider('finnhub','AAPL',parseRecommendations,env,json([{symbol:'AAPL',period:'2026-11-01',strongBuy:1,buy:1,hold:1,sell:0,strongSell:0}]),reserve);
 expect(ok.status).toBe('ok');expect(ok.data).toHaveLength(1);
});
it('retries a failed source after ten minutes instead of keeping the failure all day',async()=>{
 let t=0;const clock=()=>t;
 const load=vi.fn(async()=>({status:'unavailable' as const,data:[] as number[],reason:'quota' as const}));
 const source=cachedSource('test-failure',load);
 expect((await source('AAPL',clock)).reason).toBe('quota');
 t=599_000;await source('AAPL',clock);expect(load).toHaveBeenCalledTimes(1);
 load.mockResolvedValueOnce({status:'ok',data:[1]} as never);
 t=601_000;expect((await source('AAPL',clock)).status).toBe('ok');expect(load).toHaveBeenCalledTimes(2);
});

it('isolates different sources and keeps cooldown entries bounded',async()=>{
 const load=vi.fn(async()=>({status:'unavailable' as const,data:[] as number[],reason:'quota' as const}));
 const other=vi.fn(async()=>({status:'unavailable' as const,data:[] as number[],reason:'provider' as const}));
 const a=cachedSource('test-cache-a',load),b=cachedSource('test-cache-b',other),clock=()=>0;
 await a('AAPL',clock);expect((await b('AAPL',clock)).reason).toBe('provider');
 for(let i=0;i<512;i++)await a('TEST'+i,clock);
 await a('TEST511',clock);expect(load).toHaveBeenCalledTimes(513);
 await a('AAPL',clock);expect(load).toHaveBeenCalledTimes(514);
});
