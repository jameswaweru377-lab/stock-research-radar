import {afterEach,describe,expect,it,vi} from 'vitest';
const {owner,lookup,enabled,screen,privateSite}=vi.hoisted(()=>({owner:vi.fn(),lookup:vi.fn(),enabled:vi.fn(),screen:vi.fn(),privateSite:vi.fn()}));
vi.mock('../../../../../lib/private-session',()=>({accessCookie:'radar-access',ownerFor:owner,privateEnabled:privateSite}));
vi.mock('../../../../../lib/market/alpaca-historical-research',async importOriginal=>({...await importOriginal<typeof import('../../../../../lib/market/alpaca-historical-research')>(),getAlpacaHistoricalResearch:lookup,alpacaHistoricalResearchEnabled:enabled}));
vi.mock('../../../../../lib/studio/market-wide-research.server',()=>({getIssuerScreen:screen}));
import {GET} from './route';
const params='?symbol=AAPL&kind=bars&session=regular&date=2026-11-30&feed=sip';
const req=(p=params,headers:Record<string,string>={})=>new Request('http://localhost:3000/api/account/research/alpaca-history'+p,{headers:{cookie:'radar-access=sample.token.value',...headers}});
describe('owner historical Alpaca route',()=>{
 afterEach(()=>vi.resetAllMocks());
 it('rejects cross-origin or unauthenticated requests and malformed inputs before backend lookup',async()=>{
  privateSite.mockReturnValue(false);expect((await GET(req())).status).toBe(403);
  privateSite.mockReturnValue(true);expect((await GET(req(params,{'sec-fetch-site':'cross-site'}))).status).toBe(403);
  expect((await GET(req(params,{origin:'https://other.example'}))).status).toBe(403);
  expect((await GET(req(params+'&feed=iex'))).status).toBe(400);
  expect((await GET(req(params.replace('sip','boats')))).status).toBe(400);
  owner.mockResolvedValue(null);expect((await GET(req())).status).toBe(401);
  expect(lookup).not.toHaveBeenCalled();expect(screen).not.toHaveBeenCalled();
 });
 it('fails closed before storage reads when disabled, and checks screened symbols without triggering discovery',async()=>{
  privateSite.mockReturnValue(true);owner.mockResolvedValue({id:'owner'});enabled.mockReturnValue(false);
  let response=await GET(req(params.replace('AAPL','ZZZ')));expect(response.status).toBe(200);expect((await response.json()).status).toBe('disabled');expect(screen).not.toHaveBeenCalled();
  enabled.mockReturnValue(true);screen.mockResolvedValue({status:'ok',records:[{symbol:'ZZZ',status:'incomplete'},{symbol:'FAIL',status:'unavailable'}]});
  expect((await GET(req(params.replace('AAPL','UNKNOWN')))).status).toBe(404);
  expect((await GET(req(params.replace('AAPL','FAIL')))).status).toBe(404);
  expect(lookup).not.toHaveBeenCalled();
  lookup.mockResolvedValue({symbol:'ZZZ',status:'empty',rows:[]});response=await GET(req(params.replace('AAPL','ZZZ')));
  expect(response.status).toBe(200);expect(response.headers.get('Cache-Control')).toBe('private, no-store, max-age=0');expect(await response.json()).toEqual({symbol:'ZZZ',status:'empty',rows:[]});
  expect(lookup).toHaveBeenCalledExactlyOnceWith({symbol:'ZZZ',kind:'bars',session:'regular',date:'2026-11-30',feed:'sip'});
 });
});
