import {afterEach,describe,expect,it,vi} from 'vitest';
vi.mock('./luna-server',()=>({readLunaHistory:vi.fn()}));
import {readLunaHistory} from './luna-server';
import {dailyCloses,lunaScorecard,scorecardLimits} from './luna-scorecard.server';

const bar=(t:string,c:number)=>({t,o:c,h:c,l:c,c,v:1000});
afterEach(()=>{vi.unstubAllEnvs();vi.mocked(readLunaHistory).mockReset();});

describe('Luna scorecard prices',()=>{
 it('asks Alpaca IEX for split-adjusted daily bars and stops after four pages',async()=>{
  const calls:URL[]=[];
  const fetcher=vi.fn(async(u:RequestInfo|URL)=>{calls.push(new URL(String(u)));return Response.json({bars:{AAA:[bar('2026-11-03T05:00:00Z',10)],SPY:[bar('2026-11-03T05:00:00Z',500)]},next_page_token:'more'});});
  const bars=await dailyCloses(['AAA'],new Date('2026-10-01T00:00:00Z'),'k','s',fetcher as never);
  expect(calls).toHaveLength(scorecardLimits.maxPages);
  expect(calls[0].searchParams.get('feed')).toBe('iex');
  expect(calls[0].searchParams.get('adjustment')).toBe('split');
  expect(calls[0].searchParams.get('symbols')).toBe('AAA,SPY');
  expect(calls[1].searchParams.get('page_token')).toBe('more');
  expect(bars.AAA).toEqual([{date:'2026-11-03',close:10}]);
 });
 it('caps the number of tickers',async()=>{
  const fetcher=vi.fn(async()=>Response.json({bars:{}}));
  const many=Array.from({length:60},(_,i)=>'T'+i);
  await dailyCloses(many,new Date(),'k','s',fetcher as never);
  const u=new URL(String((fetcher.mock.calls[0] as unknown[])[0]));
  expect(u.searchParams.get('symbols')!.split(',')).toHaveLength(scorecardLimits.maxSymbols+1);
 });
 it('reports disabled or unavailable without calling Alpaca',async()=>{
  vi.stubEnv('ALPACA_API_KEY','');vi.stubEnv('ALPACA_API_SECRET','');
  const fetcher=vi.fn();
  vi.mocked(readLunaHistory).mockResolvedValue({status:'disabled',reports:[],history:'recent'});
  expect(await lunaScorecard(fetcher as never)).toEqual({status:'disabled'});
  vi.mocked(readLunaHistory).mockResolvedValue({status:'ready',reports:[],history:'full'});
  expect(await lunaScorecard(fetcher as never)).toEqual({status:'unavailable'});
  expect(fetcher).not.toHaveBeenCalled();
 });
 it('grades saved reviews',async()=>{
  vi.stubEnv('ALPACA_API_KEY','k');vi.stubEnv('ALPACA_API_SECRET','s');
  vi.mocked(readLunaHistory).mockResolvedValue({status:'ready',history:'full',reports:[{key:'a',symbols:['AAA'],publishedAt:'2026-11-04T15:00:00Z',generatedAt:'2026-11-04T16:00:00Z',headline:'h',impact:'',risk:'',question:''}]});
  const days=['2026-11-03','2026-11-04','2026-11-05','2026-11-06','2026-11-09','2026-11-10'];
  const fetcher=vi.fn(async()=>Response.json({bars:{AAA:days.map((d,i)=>bar(d+'T05:00:00Z',i===5?110:100)),SPY:days.map(d=>bar(d+'T05:00:00Z',500))}}));
  const out=await lunaScorecard(fetcher as never);
  expect(out.status).toBe('ready');
  expect(out.scorecard).toMatchObject({graded:1,moved:1,movedShare:100});
 });
});
