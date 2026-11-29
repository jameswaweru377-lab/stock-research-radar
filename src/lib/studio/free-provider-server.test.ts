import {expect,it,vi} from 'vitest';
import {fetchProvider} from './free-provider-server';
import {parseRecommendations} from './free-provider-data';
const env={RADAR_PRIVATE_SITE_ENABLED:'true',RADAR_FINNHUB_ENABLED:'true',FINNHUB_API_KEY:'example_test_key'};
it('does not call a paid or external endpoint without private opt-in and an atomic permit',async()=>{
 const fetcher=vi.fn();const reserve=vi.fn(async()=>false);
 expect(await fetchProvider('finnhub','AAPL',parseRecommendations,{},fetcher,reserve)).toEqual({status:'disabled',data:[]});expect(reserve).not.toHaveBeenCalled();
 expect(await fetchProvider('finnhub','AAPL',parseRecommendations,env,fetcher,reserve)).toEqual({status:'unavailable',data:[]});expect(fetcher).not.toHaveBeenCalled();
});
it('keeps Finnhub credentials out of URLs and refuses quota response as data',async()=>{
 const fetcher=vi.fn<typeof fetch>(async()=>Response.json({error:'quota exceeded'},{status:429}));const reserve=vi.fn(async()=>true);
 const result=await fetchProvider('finnhub','AAPL',parseRecommendations,env,fetcher,reserve);
 expect(result.status).toBe('unavailable');expect(fetcher).toHaveBeenCalledWith(expect.any(URL),expect.objectContaining({headers:{Accept:'application/json','X-Finnhub-Token':env.FINNHUB_API_KEY},redirect:'manual'}));
 expect(String(fetcher.mock.calls[0][0])).not.toContain(env.FINNHUB_API_KEY);
 expect(reserve).toHaveBeenCalledOnce();
});
