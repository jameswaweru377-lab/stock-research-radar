import {beforeEach,describe,expect,it,vi} from 'vitest';
import type {FinnhubEvidence,FinnhubEvidenceStatus} from '../../../../../lib/studio/finnhub-evidence';
const mocks=vi.hoisted(()=>({
 privateEnabled:vi.fn(()=>true),ownerFor:vi.fn(async()=>true),getNewsEvidence:vi.fn(),
 readQualityList:vi.fn(async()=>null),marketNews:vi.fn(),
}));
vi.mock('../../../../../lib/private-session',()=>({accessCookie:'access',ownerFor:mocks.ownerFor,privateEnabled:mocks.privateEnabled}));
vi.mock('../../../../../lib/studio/news',async importOriginal=>({...await importOriginal<typeof import('../../../../../lib/studio/news')>(),getNewsEvidence:mocks.getNewsEvidence}));
vi.mock('../../../../../lib/market/listing-snapshot.server',()=>({readQualityList:mocks.readQualityList}));
vi.mock('../../../../../lib/studio/why-scan',()=>({FIXED_BIG_NAMES:[],scanPool:({watchlist}:{watchlist:string[]})=>watchlist}));
vi.mock('../../../../../lib/studio/finnhub-evidence-server',()=>({ownerFinnhubMarketNews:mocks.marketNews}));
import {POST} from './route';
const url='https://radar.example/api/account/research/top-story';
const request=(watchlist:string[],origin='https://radar.example')=>new Request(url,{method:'POST',headers:{origin,cookie:'access=owner','Content-Type':'application/json'},body:JSON.stringify({watchlist})});
const before=(hours:number)=>new Date(Date.now()-hours*3600_000).toISOString();
const row=(headline:string,hours:number,url='https://example.com/story')=>({id:headline,label:headline,date:before(hours),fields:[{label:'Publisher',value:'Wire'}],url});
const market=(status:FinnhubEvidenceStatus='ok'):FinnhubEvidence=>({
 category:'market-news',status,source:'Finnhub',sourceUrl:'https://finnhub.io/docs/api/market-news',retrievedAt:before(0),asOf:before(1),
 rows:[row('US inflation rises',3),row('Fed cuts rates',1),row('Fed raises rates',-1),row('US GDP rises',0.5,'')],
});
const earnings=(symbol:string)=>({id:'a',headline:symbol+' reports earnings',publishedAt:before(2),source:'Alpaca publisher',url:'https://example.com/alpaca',symbols:[symbol],category:'earnings',material:true});
beforeEach(()=>{
 vi.resetAllMocks();
 mocks.privateEnabled.mockReturnValue(true);
 mocks.ownerFor.mockResolvedValue(true);
 mocks.readQualityList.mockResolvedValue(null);
 mocks.getNewsEvidence.mockResolvedValue({status:'ok',items:[]});
 mocks.marketNews.mockResolvedValue(market());
});
describe('owner Today top story',()=>{
 it('retains higher-priority Alpaca news when Finnhub has only general headlines',async()=>{
  mocks.getNewsEvidence.mockResolvedValue({status:'ok',items:[earnings('AAPL')]});
  expect(await (await POST(request(['AAPL']))).json()).toMatchObject({status:'ok',story:{headline:'AAPL reports earnings',symbol:'AAPL'},marketStory:null});
  expect(mocks.marketNews).not.toHaveBeenCalled();
 });
 it('skips Finnhub even if it might have a stronger headline when primary is sufficient',async()=>{
  mocks.getNewsEvidence.mockResolvedValue({status:'ok',items:[earnings('NVDA')]});
  mocks.marketNews.mockResolvedValue({...market(),rows:[row('Fed cuts interest rates',1)]});
  expect(await (await POST(request(['NVDA']))).json()).toMatchObject({status:'ok',story:{symbol:'NVDA'},marketStory:null});
 });
 it('uses eligible Finnhub news after a successful empty Alpaca result and rechecks flags on cache hit',async()=>{
  const r=await POST(request(['MSFT']));
  expect(await r.json()).toMatchObject({status:'ok',story:null,marketStory:{headline:'Fed cuts rates',publisher:'Wire',provider:'Finnhub',older:false}});
  mocks.marketNews.mockResolvedValue(market('disabled'));
  expect(await (await POST(request(['MSFT']))).json()).toEqual({status:'ok',story:null,marketStory:null});
  expect(mocks.getNewsEvidence).toHaveBeenCalledOnce();
 });
 it.each(['disabled','unavailable','denied','quota','empty'] as const)('keeps empty state when both have no valid headlines and Finnhub is %s',async status=>{
  mocks.marketNews.mockResolvedValue(market(status));
  expect(await (await POST(request(['TEST'+status.toUpperCase()]))).json()).toEqual({status:'ok',story:null,marketStory:null});
 });
 it('still shows Alpaca when Finnhub rejects',async()=>{
  mocks.marketNews.mockRejectedValue(new Error('network'));
  mocks.getNewsEvidence.mockResolvedValue({status:'ok',items:[earnings('NETERR')]});
  expect(await (await POST(request(['NETERR']))).json()).toMatchObject({story:{symbol:'NETERR'},marketStory:null});
 });
 it('uses Finnhub when Alpaca is unavailable or a batch fails',async()=>{
  mocks.getNewsEvidence.mockResolvedValue({status:'unavailable',items:[]});
  expect(await (await POST(request(['FAIL']))).json()).toMatchObject({story:null,marketStory:{headline:'Fed cuts rates'}});
  mocks.getNewsEvidence.mockResolvedValueOnce({status:'ok',items:[]}).mockRejectedValueOnce(new Error('network'));
  expect(await (await POST(request(Array.from({length:11},(_,i)=>'B'+i)))).json()).toMatchObject({story:null,marketStory:{headline:'Fed cuts rates'}});
 });
 it('shows a clearly marked older headline when no current one exists',async()=>{
  mocks.marketNews.mockResolvedValue({...market(),rows:[row('Fed cuts rates',36)]});
  expect(await (await POST(request(['WEEKEND']))).json()).toMatchObject({story:null,marketStory:{headline:'Fed cuts rates',older:true}});
 });
 it('rejects unrelated headlines even when both feeds return data',async()=>{
  mocks.marketNews.mockResolvedValue({...market(),rows:[row('Lebanon hosts diplomatic meeting',1)]});
  mocks.getNewsEvidence.mockResolvedValue({status:'ok',items:[{...earnings('NEWS'),headline:'NEWS stock rises 2%',material:false,category:'other'}]});
  expect(await (await POST(request(['NEWS']))).json()).toEqual({status:'ok',story:null,marketStory:null});
 });
 it('preserves owner and same-origin checks before any provider call',async()=>{
  expect((await POST(request(['AUTH'],'https://other.example'))).status).toBe(403);
  mocks.ownerFor.mockResolvedValue(false);
  expect((await POST(request(['AUTH']))).status).toBe(401);
  expect(mocks.getNewsEvidence).not.toHaveBeenCalled();
  expect(mocks.marketNews).not.toHaveBeenCalled();
 });
});
