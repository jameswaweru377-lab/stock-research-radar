import { deriveSectorContext } from "./sector";
import { hasNewsCoverage } from "./news-scope";
import { getCuratedUpcomingEvents, evaluateOfficialReview } from "../sec/events";
import type { CompanyResearch, FundamentalEvidence, MarketResearch, NewsEvidence, PerformanceEvidence, StudioSnapshot } from './types';

type Profile = Pick<CompanyResearch,'symbol'|'name'|'sector'|'industry'|'discovery'>;
const num=(n:number|null):n is number=>typeof n==='number'&&Number.isFinite(n);
const clamp=(n:number)=>Math.max(0,Math.min(100,n));
const scoreValue=(n:number|null):n is number=>num(n)&&n>=0&&n<=100;
const pct=(n:number)=>`${n>0?'+':''}${n.toFixed(1)}%`;

export function unavailablePerformance(symbol:string,reason:string):PerformanceEvidence {
 return {symbol,status:'unavailable',source:'Alpaca IEX',asOf:null,retrievedAt:null,adjustmentMethod:'split',reason,latestClose:null,returns:{'1d':null,'1w':null,'1m':null,'3m':null,'6m':null,'1y':null},points:[],sma20:null,sma50:null,sma200:null,volatility:null,relativeVolume:null};
}
export function unavailableFundamentals(symbol:string,reason:string):FundamentalEvidence {
 return {symbol,status:'unavailable',source:'SEC EDGAR',asOf:null,retrievedAt:null,financialHealth:'Unassessed',valuation:'Unassessed',financialScore:null,growthScore:null,valuationScore:null,revenueGrowth:null,profitGrowth:null,freeCashFlow:null,debtToAssets:null,pe:null,reasons:[],cautions:[reason],coverage:0};
}
export function deriveMarketResearch(performance:PerformanceEvidence, sample:PerformanceEvidence[]):MarketResearch {
 const base={benchmark:'SPY',performance};
 const comparable=sample.filter(p=>p.symbol!=='SPY'&&p.status==='ok'&&p.asOf===performance.asOf&&num(p.latestClose)&&num(p.sma50));
 const breadth=comparable.length?Math.round(comparable.filter(p=>p.latestClose!>p.sma50!).length/comparable.length*100):null;
 const {latestClose,sma20,sma50,sma200,volatility,returns,status}=performance;
 if(status!=='ok'||!num(latestClose)||!num(sma20)||!num(sma50)||!num(sma200)||!num(volatility)||!num(returns['1m']))return {...base,regime:'Unavailable',breadth:null,summary:'SPY, a broad US-market proxy, lacks complete or current completed-session evidence. No market trend is asserted.'};
 let regime:MarketResearch['regime'];
 if(volatility>=40&&returns['1m']<=-15)regime='Crisis conditions';
 else if(volatility>=30)regime='High volatility';
 else if(latestClose>sma50&&sma50>sma200)regime='Bullish trend';
 else if(latestClose<sma50&&sma50<sma200)regime='Bearish trend';
 else regime='Sideways market';
 const explanation=regime==='Crisis conditions'?'Large recent declines and high volatility trigger the crisis research threshold.':regime==='High volatility'?'Recent price fluctuations exceed the high-volatility threshold.':regime==='Bullish trend'?'The proxy is above its 50-day average, which is above its 200-day average.':regime==='Bearish trend'?'The proxy is below its 50-day average, which is below its 200-day average.':'Short- and long-term trend indicators do not agree.';
 return {...base,regime,breadth,summary:`SPY: ${explanation} One-month price return ${pct(returns['1m'])}, annualized recent volatility ${volatility.toFixed(1)}%.${breadth===null?'':` ${breadth}% of ${comparable.length} comparable tracked profiles are above their 50-day average.`} This is a proxy and a small research sample, not whole-market breadth.`};
}
function ageMins(stamp:string|null,now:Date){return stamp?(now.getTime()-Date.parse(stamp))/60000:Infinity;}
// newsGate=false is only for the labelled point-in-time backfill: past news freshness cannot be rebuilt honestly.
export function deriveCompanyResearch(profile:Profile, performance:PerformanceEvidence, fundamentals:FundamentalEvidence, news:NewsEvidence, market:MarketResearch,now=new Date(),newsGate=true):CompanyResearch {
 const bank=/^financials$/i.test(profile.sector)&&/bank/i.test(profile.industry);
 if(bank) fundamentals={...fundamentals,financialHealth:'Unassessed',financialScore:null, status:fundamentals.status==='unavailable'?'unavailable':'partial',reasons:fundamentals.reasons.filter(r=>!r.startsWith('Financial health is a provisional')),cautions:[...fundamentals.cautions,'Bank balance sheets and cash flows need a sector-specific rubric (capital, funding and credit quality); industrial financial-health scoring is withheld.']};
 const reasons=[...fundamentals.reasons]; const cautions=[...fundamentals.cautions];
 const annual=performance.returns['1y'], benchmark=market.performance.returns['1y'];
 const matched=performance.status==='ok'&&market.performance.status==='ok'&&performance.asOf!==null&&performance.asOf===market.performance.asOf;
 if(num(annual))reasons.push(`One-year split-adjusted price return ${pct(annual)} (excludes dividends).`);
 if(matched&&num(annual)&&num(benchmark)){const relative=annual-benchmark;if(Number.isFinite(relative)) reasons.push(`${Math.abs(relative).toFixed(1)} percentage points ${relative>=0?'above':'below'} SPY over the comparable period.`);}
 if(/biotech|pharma|therapeutic|clinical/i.test(profile.industry))cautions.push('Drug-development companies may face clinical, regulatory, product-concentration and financing risks; check official announcements.');
 const official=fundamentals.symbol===profile.symbol?evaluateOfficialReview(fundamentals.officialReview,now):{status:'invalid' as const};
 if(official.status==='review'||official.status==='stale'){
  const filing=official.filing;
  cautions.unshift(`Recent SEC ${filing.form} item ${filing.codes.join(', ')} filed ${filing.filed} (accession ${filing.accession}): ${official.topics.join('; ')}. Review the original current report under Catalysts and filings; the topics do not establish event details or price impact. Ranking paused.${official.status==='stale'?' SEC evidence check is stale; refresh and verify.':''}`);
 }
 const material=news.items.filter(n=>n.material&&n.symbols.includes(profile.symbol));
 if(material.length)cautions.unshift(`Potential material development reported${material[0].unconfirmedSymbols?.includes(profile.symbol)?" (issuer association unconfirmed)":""}: ${material[0].headline}. Ranking paused pending verification and reassessment.`);
 if(material.length||official.status==='review'||official.status==='stale')return {...profile,performance,fundamentals,status:'under-review',score:null,reasons,cautions};
 if(official.status==='invalid'){cautions.unshift('SEC issuer review metadata is inconsistent; the source needs verification. Ranking withheld.');return {...profile,performance,fundamentals,status:'insufficient',score:null,reasons,cautions};}
 const age=ageMins(news.retrievedAt,now);
 const newsCurrent=!newsGate||news.status==='ok'&&hasNewsCoverage(news,profile.symbol,!!profile.discovery)&&Number.isFinite(age)&&age>=-1&&age<=15;
 if(!newsCurrent)cautions.push('Current provider news evidence is unavailable; ranking is withheld rather than assuming no material events.');
 if(!matched||!num(annual)||!num(benchmark)||!num(performance.volatility)||!num(market.performance.volatility)||market.performance.volatility<=0)cautions.push('Comparable current historical price, risk, or benchmark evidence is incomplete.');
 if(fundamentals.status!=='ok'||!scoreValue(fundamentals.financialScore)||!scoreValue(fundamentals.growthScore)||!scoreValue(fundamentals.valuationScore))cautions.push('Financial health, growth or valuation evidence is incomplete; no overall score is assigned.');
 if(!newsCurrent||!matched||!num(annual)||!num(benchmark)||!num(performance.volatility)||performance.volatility<0||!num(market.performance.volatility)||market.performance.volatility<=0||fundamentals.status!=='ok'||!scoreValue(fundamentals.financialScore)||!scoreValue(fundamentals.growthScore)||!scoreValue(fundamentals.valuationScore))return {...profile,performance,fundamentals,status:'insufficient',score:null,reasons,cautions};
 // Transparent, uncalibrated research-priority rubric, not expected return or buy advice.
 const periods=["1m","3m","6m","1y"] as const;
 const relativeReturns=periods.flatMap(period=>{const own=performance.returns[period],reference=market.performance.returns[period];return num(own)&&num(reference)?[clamp(50+(own-reference))]:[]});
 if(relativeReturns.length<3)return {...profile,performance,fundamentals,status:"insufficient",score:null,reasons,cautions:[...cautions,"At least three aligned monthly-to-annual return windows are required."]};
 const shortTrend=relativeReturns.reduce((a,b)=>a+b,0)/relativeReturns.length;
 const longer=(["2y","3y","5y"] as const).flatMap(period=>{
  const own=performance.longReturns?.[period],ref=market.performance.longReturns?.[period];
  if(!own||!ref||own.from!==ref.from||own.to!==ref.to||own.to!==performance.asOf||!num(own.percent)||!num(ref.percent)||own.percent<=-100||ref.percent<=-100)return [];
  const years=Number(period[0]);
  return [clamp(50+100*(Math.pow(1+own.percent/100,1/years)-Math.pow(1+ref.percent/100,1/years)))];
 });
 const trend=Math.round(longer.length?.75*shortTrend+.25*longer.reduce((a,b)=>a+b,0)/longer.length:shortTrend);
 if(longer.length)reasons.push(`Multi-year trend considers ${longer.length} matched 2Y/3Y/5Y annualized relative return windows.`);
 else cautions.push("Comparable multi-year history unavailable; the existing shorter-window trend is used.");
 const relativeVol=performance.volatility/market.performance.volatility;
 const risk=Math.round(clamp(85-25*Math.max(0,relativeVol-1)));
 if(relativeVol>2)cautions.push(`Recent volatility is ${relativeVol.toFixed(1)}x the SPY proxy; price swings may be substantial.`);
 const quarterly=fundamentals.quarterlyGrowth;
 const growth=quarterly&&num(quarterly.revenue)&&num(quarterly.earnings)?Math.round(.65*fundamentals.growthScore+.35*(clamp(50+quarterly.revenue*2)+clamp(50+quarterly.earnings*2))/2):fundamentals.growthScore;
 const components={financialHealth:fundamentals.financialScore,growth,valuation:fundamentals.valuationScore,trend,risk};
 const score=Math.round(.30*components.financialHealth+.25*growth+.20*components.valuation+.10*trend+.15*risk);
 const catalysts=getCuratedUpcomingEvents(profile.symbol,now).map(({title,scheduledAt,url})=>({title,scheduledAt,url}));
 const methodology={version:"durable-v2.1" as const,components,forwardEvidence:"unassessed" as const,catalysts,confidence:quarterly&&num(quarterly.revenue)&&num(quarterly.earnings)&&fundamentals.shareCountChange?"moderate" as const:"limited" as const};
 reasons.push("Durable v2.1 research priority: financial health 30%, growth 25%, valuation 20%, multi-period relative trend 10%, volatility 15%. Forward business and industry outlook, competitive advantage and material future catalysts require independent sourced verification.");
 if(!catalysts.length)cautions.push("No verified upcoming issuer event in the available calendar; future catalysts and competitive position remain unassessed.");
 return {...profile,performance,fundamentals,status:"researched",score,reasons,cautions,methodology};
}
export function deriveStudioSnapshot(market:MarketResearch, companies:CompanyResearch[],news:NewsEvidence,now=new Date(),applyPeerValuation=false,externalPeers:Record<string,CompanyResearch[]>={}):StudioSnapshot {
 // Same-industry, same fiscal-period/source and price-session evidence only.
 // A small or unavailable peer sample is neutral rather than a cheap-stock bonus.
 const adjusted=applyPeerValuation?companies.map(company=>{
  const independent=deriveSectorContext(company,externalPeers[company.symbol]??[]).valuationComparison;
  const peers=independent.sampleCount>=3?independent:deriveSectorContext(company,companies).valuationComparison;
  const comparable=peers.sampleCount>=3&&peers.companyPe!==null&&peers.medianPe!==null&&peers.medianPe>0;
  const valuation=comparable?Math.round(clamp(50+35*Math.log2(peers.medianPe!/peers.companyPe!))):50;
  const peerValuation={medianPe:comparable?peers.medianPe:null,sampleCount:peers.sampleCount,score:valuation,basis:comparable?"industry" as const:"neutral" as const};
  if(company.status!=="researched"||!company.methodology||company.score===null)return {...company,peerValuation};
  const components={...company.methodology.components,valuation};
  const score=Math.round(.30*components.financialHealth+.25*components.growth+.20*valuation+.10*components.trend+.15*components.risk);
  return {...company,peerValuation,score,methodology:{...company.methodology,version:"durable-v2.2" as const,components},reasons:[...company.reasons.filter(r=>!r.startsWith("Durable v2.1 research priority:")&&!r.startsWith("Industry-relative annual P/E")&&!r.startsWith("Insufficient comparable industry P/E")&&!r.startsWith("Durable v2.2:")), ...(independent.sampleCount>=3?[`Independently verified SEC and price peer evidence: ${externalPeers[company.symbol].map(p=>p.symbol).join(", ")}.`]:[]),comparable?`Industry-relative annual P/E compared with ${peers.sampleCount} matched peers.`:"Insufficient comparable industry P/E coverage; valuation contribution is neutral.", "Durable v2.2: analyst consensus unverified; growth retains 25% and analyst ratings contribute 0% until validated."]};
 }):[...companies];
 const sorted=adjusted.sort((a,b)=>{const priority=(v:CompanyResearch)=>v.status==='researched'?0:v.status==='under-review'?1:2;return priority(a)-priority(b)||(b.score??-1)-(a.score??-1)||a.symbol.localeCompare(b.symbol);});
 const ranked=sorted.filter(c=>c.status==='researched');const review=sorted.filter(c=>c.status==='under-review');
 const missing=sorted.length-ranked.length-review.length;
 const summary=`${market.regime==='Unavailable'?'Market direction is not established from current evidence.':`Market proxy: ${market.regime.toLowerCase()}.`} ${ranked.length} of ${sorted.length} tracked companies have sufficient evidence for a provisional research score; ${review.length} require material-event review and ${missing} lack comparable evidence.`;
 const bullets=[market.summary,`${ranked.length} ranked research profiles; ${review.length} paused by potential material developments; ${missing} unscored.`,news.status==='ok'?`${news.items.length} eligible recent provider news entries reviewed; coverage is limited to available sources, not a guarantee that all news is known.`:'News coverage is unavailable; review current information manually.',ranked.length?`Highest research priority in this tracked sample: ${ranked[0].name}; inspect all source dates, risks and assumptions.`:'No company currently meets all evidence gates.'];
 return {modelVersion:applyPeerValuation?"durable-v2.2":"durable-v2.1",generatedAt:now.toISOString(),market,companies:sorted,news,summary,report:{title:'Daily research summary',bullets,status:market.regime!=='Unavailable'&&news.status==='ok'&&ranked.length>0?'ready':'partial'},liveExecution:false};
}
