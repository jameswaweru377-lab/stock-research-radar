import {beforeEach,describe,expect,it,vi} from 'vitest';
import type {FinnhubEvidence,FinnhubEvidenceStatus} from '../../../../../lib/studio/finnhub-evidence';
const mocks=vi.hoisted(()=>({
 privateEnabled:vi.fn(()=>true),ownerFor:vi.fn(async()=>true),getNewsEvidence:vi.fn(),
 readQualityList:vi.fn(async()=>null),marketNews:vi.fn(),
}));
vi.mock('../../../../../lib/private-session',()=>({accessCookie:'access',privateEnabled:mocks.privateEnabled,ownerFor:mocks.ownerFor}));
vi.mock('../../../../../lib/studio/news',()=>({getNewsEvidence:mocks.getNewsEvidence}));
vi.mock('../../../../../lib/market/listing-snapshot.server',()=>({readQualityList:mocks.readQualityList}));
vi.mock('../../../../../lib/studio/why-scan',()=>({FIXED_BIG_NAMES:[],scanPool:({watchlist}:{watchlist:string[]})=>watchlist}));
vi.mock('../../../../../lib/studio/finnhub-evidence-server',()=>({ownerFinnhubMarketNews:mocks.marketNews}));
import {POST} from './route';
const url='https://radar.example/api/account/research/top-story';
const request=(watchlist:string[],origin='https://radar.example')=>new Request(url,{method:'POST',headers:{origin,cookie:'access=owner','Content-Type':'application/json'},body:JSON.stringify({watchlist})});
const before=(hours:number)=>new Date(Date.now()-hours*3600_000).toISOString();
const item=(headline:string,hours:number,url='https://example.com/story')=>({id:headline,label:headline,date:before(hours),fields:[{label:'Publisher',value:'Wire'}],url});
const market=(status:FinnhubEvidenceStatus='ok'):FinnhubEvidence=>({
 category:'market-news',status,source:'Finnhub',sourceUrl:'https://finnhub.io/docs/api/market-news',retrievedAt:before(0),asOf:before(1),
 rows:[item('Older',3),item('Latest valid',1),item('Future',-1),item('Stale',25),item('Missing link',0.5,'')],
});
beforeEach(()=>{
 vi.resetAllMocks();
 mocks.privateEnabled.mockReturnValue(true);
 mocks.ownerFor.mockResolvedValue(true);
 mocks.readQualityList.mockResolvedValue(null);
 mocks.getNewsEvidence.mockResolvedValue({status:'ok',items:[]});
 mocks.marketNews.mockResolvedValue(market());
});
describe('owner Today top story',()=>{
 it('uses eligible Alpaca news first and never spends Finnhub quota',async()=>{
  mocks.getNewsEvidence.mockResolvedValue({status:'ok',items:[{id:'a',headline:'AAPL reports earnings',publishedAt:before(2),source:'Alpaca publisher',url:'https://example.com/alpaca',symbols:['AAPL'],category:'earnings',material:true}]});
  const r=await POST(request(['AAPL']));
  expect(await r.json()).toMatchObject({status:'ok',story:{headline:'AAPL reports earnings',symbol:'AAPL'},marketStory:null});
  expect(mocks.marketNews).not.toHaveBeenCalled();
 });
 it('uses latest valid market headline only after a successful ineligible Alpaca result',async()=>{
  mocks.getNewsEvidence.mockResolvedValue({status:'ok',items:[{headline:'Market roundup',publishedAt:before(1),symbols:['MSFT'],category:'market',material:false}]});
  const r=await POST(request(['MSFT']));
  expect(await r.json()).toEqual({status:'ok',story:null,marketStory:{headline:'Latest valid',publisher:'Wire',publishedAt:expect.any(String),url:'https://example.com/story'}});
  expect(mocks.marketNews).toHaveBeenCalledOnce();
  // The primary cache may be reused, but never bypass the adapter's current enable flag.
  mocks.marketNews.mockResolvedValue(market('disabled'));
  expect(await (await POST(request(['MSFT']))).json()).toEqual({status:'ok',story:null,marketStory:null});
  expect(mocks.getNewsEvidence).toHaveBeenCalledOnce();
 });
 it.each(['disabled','unavailable','denied','quota','empty'] as const)('keeps empty state when Finnhub is %s',async status=>{
  mocks.marketNews.mockResolvedValue(market(status));
  const r=await POST(request(['TEST'+status.toUpperCase()]));
  expect(await r.json()).toEqual({status:'ok',story:null,marketStory:null});
 });
 it('keeps empty state if Finnhub unexpectedly rejects',async()=>{
  mocks.marketNews.mockRejectedValue(new Error('network'));
  expect(await (await POST(request(['NETERR']))).json()).toEqual({status:'ok',story:null,marketStory:null});
 });
 it('never uses Finnhub when Alpaca is unavailable',async()=>{
  mocks.getNewsEvidence.mockResolvedValue({status:'unavailable',items:[]});
  const r=await POST(request(['FAIL']));
  expect(r.status).toBe(503);
  expect(mocks.marketNews).not.toHaveBeenCalled();
 });
 it('does not claim an empty Alpaca result when a batch is unavailable',async()=>{
  mocks.getNewsEvidence.mockResolvedValueOnce({status:'ok',items:[]}).mockRejectedValueOnce(new Error('network'));
  const r=await POST(request(Array.from({length:11},(_,i)=>'B'+i)));
  expect(await r.json()).toEqual({status:'ok',story:null,marketStory:null});
  expect(mocks.marketNews).not.toHaveBeenCalled();
 });
 it('preserves owner and same-origin checks before any provider call',async()=>{
  expect((await POST(request(['AUTH'],'https://other.example'))).status).toBe(403);
  mocks.ownerFor.mockResolvedValue(false);
  expect((await POST(request(['AUTH']))).status).toBe(401);
  expect(mocks.getNewsEvidence).not.toHaveBeenCalled();
  expect(mocks.marketNews).not.toHaveBeenCalled();
 });
});
