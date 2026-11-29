import { describe, expect, it } from 'vitest';
import { deriveCompanyResearch, deriveMarketResearch, deriveStudioSnapshot } from './snapshot-logic';
import { baselineNewsSymbols } from './news-scope';
import type { FundamentalEvidence, NewsEvidence, PerformanceEvidence } from './types';
const now = new Date('2026-11-28T10:00:00Z');
const p = (symbol: string, patch: Partial<PerformanceEvidence> = {}): PerformanceEvidence => ({ symbol, status:'ok', source:'Alpaca IEX', asOf:'2026-11-27', retrievedAt:now.toISOString(), adjustmentMethod:'split', reason:null, latestClose:120, returns:{'1d':1,'1w':2,'1m':4,'3m':7,'6m':10,'1y':20}, points:[], sma20:118,sma50:115,sma200:100,volatility:22,relativeVolume:1.1, ...patch });
const f = (patch: Partial<FundamentalEvidence> = {}): FundamentalEvidence => ({symbol:'TEST',status:'ok',source:'SEC EDGAR',asOf:'2025-12-31',retrievedAt:now.toISOString(),financialHealth:'Strong',valuation:'Mid-range multiple',financialScore:80,growthScore:70,valuationScore:60,revenueGrowth:12,profitGrowth:15,freeCashFlow:100,debtToAssets:0.2,pe:20,reasons:['Positive cash flow'],cautions:[],coverage:1,...patch});
const profile={symbol:'TEST', name:'Example',sector:'Technology',industry:'Software'};
const news:NewsEvidence={status:'ok',source:'Alpaca news',retrievedAt:now.toISOString(),reason:null,items:[]};
const market=()=>deriveMarketResearch(p('SPY'),[p('TEST')]);
describe('Studio evidence classification',()=>{
 it('uses a sourced broad-market proxy and a comparable sample for breadth',()=>{const m=market();expect(m.benchmark).toBe('SPY');expect(m.regime).toBe('Bullish trend');expect(m.breadth).toBe(100);expect(m.summary).toContain('SPY');});
 it('fails closed if market evidence is stale or incomplete',()=>{expect(deriveMarketResearch(p('SPY',{status:'stale'}),[p('TEST')]).regime).toBe('Unavailable');expect(deriveMarketResearch(p('SPY',{sma200:null}),[]).regime).toBe('Unavailable');});
 it('includes a score only for comparable complete research evidence',()=>{const c=deriveCompanyResearch(profile,p('TEST'),f(),news,market(),now);expect(c.status).toBe('researched');expect(c.score).toBeGreaterThan(0);expect(c.score).toBeLessThanOrEqual(100);expect(c.reasons.length).toBeGreaterThan(0);});
 it('overrides a strong score with a material news review',()=>{const c=deriveCompanyResearch(profile,p('TEST'),f(),{...news,items:[{id:'1',headline:'Leadership changed',summary:'Check the announcement',publishedAt:'2026-11-28T09:00:00Z',source:'Alpaca news',url:null,symbols:['TEST'],category:'leadership',material:true}]},market(),now);expect(c.status).toBe('under-review');expect(c.score).toBeNull();expect(c.cautions.join(' ')).toMatch(/material/i);});
 it('does not rank absent or stale news, loss-making/unassessed valuation or mismatched dates',()=>{for(const [performance,fundamental,newsEvidence] of [[p('TEST'),f({valuationScore:null}),news],[p('TEST'),f(),{...news,status:'unavailable'}],[p('TEST',{asOf:'2026-11-26'}),f(),news],[p('TEST'),f(),{...news,retrievedAt:'2026-11-28T09:00:00Z'}]] as [PerformanceEvidence,FundamentalEvidence,NewsEvidence][]){const c=deriveCompanyResearch(profile,performance,fundamental,newsEvidence,market(),now);expect(c.status).toBe('insufficient');expect(c.score).toBeNull();}});
 it('never gives a ranked score merely because a biotech has soaring prices but incomplete fundamentals',()=>{const c=deriveCompanyResearch({...profile,industry:'Biotechnology'},p('TEST',{returns:{...p('TEST').returns,'1y':250}}),f({status:'partial',valuation:'Not meaningful',valuationScore:null}),news,market(),now);expect(c.score).toBeNull();expect(c.cautions.join(' ')).toContain('clinical');});
 it('withholds the industrial rubric and financial-health label for banks',()=>{const c=deriveCompanyResearch({...profile,sector:'Financials',industry:'Diversified banks'},p('TEST'),f(),news,market(),now);expect(c.score).toBeNull();expect(c.status).toBe('insufficient');expect(c.fundamentals.financialHealth).toBe('Unassessed');expect(c.cautions.join(' ')).toMatch(/bank/i);});
 it('creates a real-coverage daily summary and preserves research-only',()=>{const c=deriveCompanyResearch(profile,p('TEST'),f(),news,market(),now);const r=deriveStudioSnapshot(market(),[c],news,now);expect(r.report.status).toBe('ready');expect(r.liveExecution).toBe(false);expect(r.summary).toContain('1');});
});

describe('discovered-company evidence gates',()=>{
 const candidate={symbol:'NEW',name:'New issuer',sector:'Manufacturing',industry:'Electronic equipment',discovery:{sampleDate:'2026-11-28',cik:'0000000012',exchange:'NYSE'}};
 const covered={...news,coveredSymbols:[...baselineNewsSymbols,'NEW']};
 const fundamentals=f({symbol:'NEW',financialScore:95,growthScore:95,valuationScore:95});
 const price=p('NEW',{returns:{...p('NEW').returns,'1y':75}});
 it('can outrank the curated profile with the identical evidence rubric',()=>{
  const core=deriveCompanyResearch({...profile,symbol:'AAPL'},p('AAPL'),f({symbol:'AAPL'}),covered,market(),now);
  const discovered=deriveCompanyResearch(candidate,price,fundamentals,covered,market(),now);
  expect(discovered.status).toBe('researched');
  expect(discovered.score).toBeGreaterThan(core.score!);
  expect(deriveStudioSnapshot(market(),[core,discovered],covered,now).companies[0].symbol).toBe('NEW');
 });
 it('withholds a discovery rank if news scope changes or material news appears',()=>{
  for(const n of [news,{...covered,coveredSymbols:[...baselineNewsSymbols]},{...covered,status:'unavailable' as const}]){
   expect(deriveCompanyResearch(candidate,price,fundamentals,n,market(),now)).toMatchObject({status:'insufficient',score:null});
  }
  expect(deriveCompanyResearch(candidate,price,fundamentals,{...covered,items:[{id:'new-event',headline:'CEO resigns',summary:'Review',publishedAt:now.toISOString(),source:'Alpaca News',url:null,symbols:['NEW'],category:'leadership',material:true}]},market(),now)).toMatchObject({status:'under-review',score:null});
 });
});

it("uses versioned multi-period research components and does not score unsupported future claims",()=>{
 const c=deriveCompanyResearch(profile,p("TEST"),f(),news,market(),now);
 expect(c.methodology).toMatchObject({version:"durable-v2.1",forwardEvidence:"unassessed",components:{financialHealth:80,growth:70,valuation:60}});
 expect(c.methodology?.components.trend).toBeGreaterThan(0);
});

it("keeps recent trend dominant while considering matched multi-year performance and never penalizes missing longer history",()=>{
 const baseline=deriveCompanyResearch(profile,p("TEST"),f(),news,market(),now);
 const anchor={from:"2021-11-26",to:"2026-11-27",retrievedAt:now.toISOString(),percent:100};
 const older=p("TEST",{longReturns:{"5y":{...anchor,percent:300}}});
 const reference=p("SPY",{longReturns:{"5y":anchor}});
 const result=deriveCompanyResearch(profile,older,f(),news,deriveMarketResearch(reference,[older]),now);
 expect(result.methodology?.components.trend).toBeGreaterThan(baseline.methodology!.components.trend);
 expect(result.methodology?.version).toBe("durable-v2.1");
 const mismatched=p("SPY",{longReturns:{"5y":{...anchor,from:"2021-11-25"}}});
 expect(deriveCompanyResearch(profile,older,f(),news,deriveMarketResearch(mismatched,[older]),now).score).toBe(baseline.score);
});

it("uses only matched industry peers for valuation, with neutral insufficient coverage",()=>{
 const company=deriveCompanyResearch(profile,p("TEST"),f({pe:10}),news,market(),now);
 const peer=(symbol:string,pe:number,industry="Software")=>({...company,symbol,industry,performance:p(symbol),fundamentals:f({symbol,pe})});
 const sparse=deriveStudioSnapshot(market(),[company,peer("BANK",2,"Banks")],news,now,true).companies.find(c=>c.symbol==="TEST")!;
 expect(sparse.methodology?.components.valuation).toBe(50);
 const full=deriveStudioSnapshot(market(),[company,peer("P1",20),peer("P2",25),peer("P3",30),peer("BANK",2,"Banks")],news,now,true).companies.find(c=>c.symbol==="TEST")!;
 expect(full.methodology?.components.valuation).toBeGreaterThan(50);
 expect(full.methodology?.version).toBe("durable-v2.2");
});

it("recalculates shortlist using independently verified external comparison evidence without ranking peers",async()=>{
 const {verifiedPeerContext,inspectVerifiedPeerContext,planPeerRequests}=await import("./verified-peer-evidence");
 const company=deriveCompanyResearch(profile,p('TEST'),f(),news,market(),now);
 const other={...company,symbol:'OTHER',industry:'Other industry',performance:p('OTHER'),fundamentals:f({symbol:'OTHER'}),methodology:{...company.methodology!,components:{...company.methodology!.components,financialHealth:90}}};
 const baseline=deriveStudioSnapshot(market(),[company,other],news,now,true);
 const before=baseline.companies.find(c=>c.symbol==='TEST')!;
 expect(baseline.companies[0].symbol).toBe('OTHER');
 const sec=(symbol:string,cik:string,sic='7372')=>({status:'ok' as const,source:'SEC EDGAR',symbol,company:symbol,cik,retrievedAt:now.toISOString(),facts:[],history:{},ratios:[],filings:[],identity:{entityType:'operating',sic,sicDescription:'Software',listings:[{symbol,exchange:'NASDAQ'}]}});
 const evidence=(symbol:string,cik:string,sic='7372',asOf='2025-12-31')=>({sec:sec(symbol,cik,sic),performance:p(symbol),fundamentals:f({symbol,pe:40,asOf})});
 const peers=verifiedPeerContext(company,sec('TEST','1'),[evidence('AAA','2'),evidence('BBB','3'),evidence('CCC','4'),evidence('BAD','5','9999'),evidence('OLD','6','7372','2024-12-31'),evidence('DUP','2')]);
 expect(peers.map(c=>c.symbol)).toEqual(['AAA','BBB','CCC']);
 const checks=inspectVerifiedPeerContext(company,sec('TEST','1'),[
  {symbol:'AAA',...evidence('AAA','2')},{symbol:'BAD',...evidence('BAD','5','9999')},
  {symbol:'OLD',...evidence('OLD','6','7372','2024-12-31')},{symbol:'MISSING'},
  {symbol:'DUP',...evidence('DUP','2')}]);
 expect(checks.rows.map(r=>r.status)).toEqual(['verified','rejected','rejected','rejected','rejected']);
 expect(checks.rows.map(r=>r.reason)).toEqual([
  'Comparable SEC and completed-session market evidence verified','SEC industry code does not match focal issuer',
  'Fiscal year-end differs from focal issuer','SEC retrieval did not complete within time budget','SEC ticker or distinct issuer check failed']);
 const report={key:'a',headline:'Review',symbols:['TEST','OTHER'],kind:'verification' as const,publishedAt:now.toISOString(),generatedAt:now.toISOString(),impact:'',risk:'',question:'',peerSuggestions:[{symbol:'TEST',peers:['AAA','OTHER']},{symbol:'OTHER',peers:['BBB']}]};
 const plan=planPeerRequests({...baseline,companies:baseline.companies.map(c=>c.symbol==='OTHER'?{...c,status:'insufficient',score:null}:c)},[report],now);
 expect(plan.requests).toEqual([{symbol:'TEST',peers:['AAA','OTHER']}]);
 expect(plan.diagnostics.find(c=>c.symbol==='TEST')?.peers[1].status).toBe('pending');
 expect(plan.diagnostics.find(c=>c.symbol==='OTHER')?.reason).toContain('unranked');
 const after=deriveStudioSnapshot(market(),baseline.companies,news,now,true,{TEST:peers});
 expect(after.companies).toHaveLength(2);
 expect(after.companies[0].symbol).toBe('TEST');
 expect(after.companies[0].peerValuation).toMatchObject({basis:'industry',sampleCount:3,medianPe:40,score:85});
 expect(after.companies[0].score).toBe(before.score!+7);
 const rejected=deriveStudioSnapshot(market(),baseline.companies,news,now,true,{TEST:peers.slice(0,2)});
 expect(rejected.companies.find(c=>c.symbol==='TEST')?.score).toBe(before.score);
});

it("plans all eligible groups in rank order and adds independent catalog leads without AI",async()=>{
 const {planPeerRequests}=await import("./verified-peer-evidence");
 const focal=deriveCompanyResearch({...profile,industry:"Enterprise software"},p('TEST'),f({issuerSic:"7372"}),news,market(),now);
 const companies=Array.from({length:6},(_,i)=>({...focal,symbol:"S"+i,score:90-i,peerValuation:{basis:"neutral" as const,medianPe:null,sampleCount:0,score:50}}));
 const base={...deriveStudioSnapshot(market(),companies,news,now,true),companies};
 const candidates=["ORCL","CRM","ADBE","NOW"].map((symbol,i)=>({symbol,name:symbol,cik:String(i+100),exchange:"NYSE"}));
 const plan=planPeerRequests(base,[],now,candidates);
 expect(plan.requests.map(r=>r.symbol)).toEqual(companies.map(c=>c.symbol));
 expect(plan.requests.every(r=>r.peers.length===4)).toBe(true);
 expect(plan.requests.flatMap(r=>r.peers)).toHaveLength(24);
});
