import {createHash} from 'node:crypto';
import type {CompanyResearch,StudioSnapshot} from './types';
import {makeRequest,type LunaEvent} from './luna';
export {evidenceConfidence} from './research-confidence';
const finite=(v:unknown):v is number=>typeof v==='number'&&Number.isFinite(v);
const fmt=(v:unknown)=>finite(v)?String(Math.round(v*100)/100):'unavailable';
function issues(c:CompanyResearch){
 const f=c.fundamentals,p=c.performance;
 const out:string[]=[];
 if(c.peerValuation?.basis==='neutral'&&finite(f.pe))out.push('limited peer coverage');
 if(finite(f.revenueGrowth)&&finite(f.profitGrowth)&&Math.abs(f.revenueGrowth-f.profitGrowth)>=30)out.push('divergent revenue and earnings growth');
 if(finite(p.latestClose)&&finite(p.sma50)&&finite(p.sma200)&&(p.latestClose>p.sma50)!==(p.sma50>p.sma200))out.push('conflicting price and moving-average trend');
 return out;
}
export function rankedVerificationScope(snapshot:StudioSnapshot,now:Date,limit=15):CompanyResearch[]{
 const age=now.valueOf()-Date.parse(snapshot.generatedAt), newsAge=now.valueOf()-Date.parse(snapshot.news.retrievedAt??'');
 if(!Number.isFinite(age)||age<0||age>15*60000||snapshot.news.status!=='ok'||!Number.isFinite(newsAge)||newsAge<0||newsAge>15*60000)return [];
 return snapshot.companies.filter(c=>c.status==='researched'&&finite(c.score)&&/^[A-Z][A-Z0-9.-]{0,9}$/.test(c.symbol)).sort((a,b)=>b.score!-a.score!||a.symbol.localeCompare(b.symbol)).slice(0,Number.isInteger(limit)?Math.min(15,Math.max(1,limit)):15);
}
export function verificationCandidates(snapshot:StudioSnapshot,now:Date,limit=15):LunaEvent[]{
 return rankedVerificationScope(snapshot,now,limit).flatMap(c=>{
 const gaps=issues(c);if(!gaps.length)return [];
 const f=c.fundamentals,p=c.performance;
 const peers=snapshot.companies.filter(x=>x.symbol!==c.symbol&&x.industry===c.industry&&finite(x.fundamentals.pe)&&x.fundamentals.pe>0).slice(0,5).map(x=>x.symbol+': annual P/E '+fmt(x.fundamentals.pe)+' ('+(x.fundamentals.asOf??'unknown date')+')').join('; ');
 // Reuse identical financial-gap investigations until the evidence period changes.
 const key=createHash('sha256').update(JSON.stringify(['verification-v2-peer-evidence',c.symbol,gaps,f.asOf,c.peerValuation?.sampleCount,gaps.includes('conflicting price and moving-average trend')?p.asOf?.slice(0,7):null])).digest('hex');
 const summary=(`Issuer: ${c.name}; industry: ${c.industry}. Gaps: ${gaps.join('; ')}. SEC EDGAR financial evidence as of ${f.asOf??'unknown'}: annual P/E ${fmt(f.pe)}, revenue growth ${fmt(f.revenueGrowth)}%, earnings growth ${fmt(f.profitGrowth)}%. Comparable tracked peers (${c.peerValuation?.sampleCount??0}): ${peers||'none with usable P/E'}. Price evidence ${p.source} as of ${p.asOf??'unknown'}: close ${fmt(p.latestClose)}, SMA50 ${fmt(p.sma50)}, SMA200 ${fmt(p.sma200)}. Suggest verification steps; no external facts verified by AI.`).slice(0,850);
 const compactSummary=(c.symbol+' '+c.industry+'; '+gaps.join(', ')+'; SEC '+(f.asOf??'unknown')+' P/E '+fmt(f.pe)+' rev '+fmt(f.revenueGrowth)+'% earnings '+fmt(f.profitGrowth)+'%; peers '+(c.peerValuation?.sampleCount??0)+'; price '+(p.asOf??'unknown')+' close/SMA50/SMA200 '+fmt(p.latestClose)+'/'+fmt(p.sma50)+'/'+fmt(p.sma200)).slice(0,280);
 return [{compactSummary,key,headline:c.symbol+' · shortlist evidence review',summary,publishedAt:snapshot.generatedAt,source:'Radar evidence snapshot: SEC EDGAR and market data',symbols:[c.symbol],kind:'verification' as const}];
 });
}

export function groupVerificationCandidates(candidates:LunaEvent[],reports:{key:string;memberKeys?:string[]}[],now:Date):LunaEvent[]{
 const seen=new Set(reports.flatMap(r=>[r.key,...(r.memberKeys??[])])),pending=candidates.filter(c=>!seen.has(c.key));
 const groups:LunaEvent[]=[];
 const group=(members:LunaEvent[]):LunaEvent=>({key:createHash('sha256').update(JSON.stringify(['verification-group-v2',...members.map(x=>x.key).sort()])).digest('hex'),headline:'Shortlist evidence review · '+members.map(x=>x.symbols[0]).join(', '),summary:members.map(x=>x.compactSummary??x.summary.slice(0,280)).join('\n'),publishedAt:members[0].publishedAt,source:'Radar evidence snapshot: SEC EDGAR and market data',symbols:members.map(x=>x.symbols[0]),kind:'verification',memberKeys:members.map(x=>x.key)});
 let current:LunaEvent[]=[];
 for(const event of pending){
  const next=[...current,event];
  if(current.length&&(next.length>3||Buffer.byteLength(JSON.stringify(makeRequest(group(next),now)))>3000)){groups.push(group(current));current=[];}
  current.push(event);
 }
 if(current.length)groups.push(group(current));
 return groups;
}

