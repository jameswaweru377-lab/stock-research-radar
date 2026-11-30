import {afterEach,describe,expect,it,vi} from 'vitest';
const {owner,load,candidate,privateSite,enabled}=vi.hoisted(()=>({owner:vi.fn(),load:vi.fn(),candidate:vi.fn(),privateSite:vi.fn(),enabled:vi.fn()}));
vi.mock('../../../../../lib/private-session',()=>({accessCookie:'radar-access',ownerFor:owner,privateEnabled:privateSite}));
vi.mock('../../../../../lib/studio/finnhub-evidence-server',()=>({ownerFinnhubEvidence:load,finnhubEvidenceEnabled:enabled}));
vi.mock('../../../../../lib/studio/daily-research.server',()=>({getActiveCandidate:candidate}));
import { GET } from './route';
const request=(query='symbol=AAPL&group=company',headers:Record<string,string>={})=>new Request('https://example.test/api/account/research/finnhub-evidence?'+query,{headers:{cookie:'radar-access=sample.token.value',...headers}});
describe('private Finnhub evidence route',()=>{
 afterEach(()=>vi.resetAllMocks());
 it('rejects disabled private site, cross-site, arbitrary endpoint URL and duplicate or missing parameters',async()=>{
  privateSite.mockReturnValue(false);
  expect((await GET(request())).status).toBe(403);
  privateSite.mockReturnValue(true);
  expect((await GET(request(undefined,{'sec-fetch-site':'cross-site'}))).status).toBe(403);
  for(const query of ['symbol=AAPL&group=price-target','symbol=AAPL&group=company&group=market','symbol=AAPL','symbol=AAPL&group=company&url=https://elsewhere.com','symbol=aapl&group=company']){
   expect((await GET(request(query))).status).toBe(400);
  }
  expect(owner).not.toHaveBeenCalled();
  expect(load).not.toHaveBeenCalled();
 });
 it('authorizes owner and research symbols before provider lookup; responses never cache publicly',async()=>{
  privateSite.mockReturnValue(true);
  enabled.mockReturnValue(true);
  owner.mockResolvedValueOnce(null);
  expect((await GET(request())).status).toBe(401);
  expect(candidate).not.toHaveBeenCalled();
  owner.mockResolvedValue({id:'owner'});
  candidate.mockResolvedValue(null);
  expect((await GET(request('symbol=ZTEST&group=news'))).status).toBe(404);
  expect(load).not.toHaveBeenCalled();
  load.mockResolvedValue([]);
  const response=await GET(request());
  expect(response.status).toBe(200);
  expect(response.headers.get('Cache-Control')).toContain('private, no-store');
  expect(await response.json()).toEqual({symbol:'AAPL',group:'company',evidence:[]});
  expect(load).toHaveBeenCalledExactlyOnceWith('AAPL','company');
  candidate.mockResolvedValue({candidate:{symbol:'ZTEST'}});
  expect((await GET(request('symbol=ZTEST&group=market'))).status).toBe(200);
  expect(load).toHaveBeenCalledWith('ZTEST','market');
 });
 it('returns disabled results without discovering the market universe',async()=>{
  privateSite.mockReturnValue(true);owner.mockResolvedValue({id:'owner'});enabled.mockReturnValue(false);
  load.mockResolvedValue([{status:'disabled'}]);
  expect((await GET(request('symbol=ZTEST&group=news'))).status).toBe(200);
  expect(candidate).not.toHaveBeenCalled();
 });
 it('fails closed if owner verification is unavailable',async()=>{
  privateSite.mockReturnValue(true);owner.mockRejectedValue(Error('internal'));
  expect((await GET(request())).status).toBe(503);
  expect(load).not.toHaveBeenCalled();
 });
});
