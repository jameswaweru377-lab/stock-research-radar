import {describe,it,expect} from 'vitest';
import {verificationCandidates,evidenceConfidence,rankedVerificationScope,groupVerificationCandidates} from './luna-verification';
import type {CompanyResearch,StudioSnapshot} from './types';
const now=new Date('2026-11-29T11:00:00Z');
const company={symbol:'ABC',name:'ABC Inc',sector:'Technology',industry:'Hardware',status:'researched',score:77,peerValuation:{basis:'neutral',sampleCount:1,medianPe:null,score:50},methodology:{confidence:'moderate',components:{financialHealth:80,growth:80,valuation:50,trend:80,risk:80}},fundamentals:{asOf:'2026-09-30',source:'SEC EDGAR',pe:24,revenueGrowth:10,profitGrowth:12},performance:{asOf:'2026-11-27',source:'Alpaca IEX',returns:{'1m':5},sma50:10,sma200:9,latestClose:11}} as unknown as CompanyResearch;
const snapshot=(companies:CompanyResearch[],generatedAt=now.toISOString())=>({companies,generatedAt,news:{status:'ok',retrievedAt:now.toISOString(),items:[]}} as unknown as StudioSnapshot);
describe('selective verification',()=>{
 it('queues high ranked limited peer evidence and leaves score unchanged',()=>{
 const result=verificationCandidates(snapshot([company]),now);
 expect(result).toHaveLength(1);expect(result[0].summary).toContain('peer');expect(result[0].symbols).toEqual(['ABC']);expect(company.score).toBe(77);
 expect(evidenceConfidence(company)).toBe('limited');
 });
 it('skips routine adequately covered profiles',()=>{
 expect(verificationCandidates(snapshot([{...company,symbol:'XYZ',peerValuation:{basis:'industry',sampleCount:4,medianPe:25,score:50}}]),now)).toEqual([]);
 });
 it('deduplicates unchanged evidence across snapshot refreshes',()=>{
 expect(verificationCandidates(snapshot([company]),now)[0].key).toBe(verificationCandidates(snapshot([company],new Date(now.valueOf()+60000).toISOString()),new Date(now.valueOf()+60000))[0].key);
 });
 it('rejects stale snapshots and unavailable news',()=>{
 expect(verificationCandidates(snapshot([company],'2026-11-28T11:00:00Z'),now)).toEqual([]);
 expect(verificationCandidates({...snapshot([company]),news:{status:'unavailable',retrievedAt:null,items:[],source:'test',reason:null}},now)).toEqual([]);
 });
});

it('screens exactly the top fifteen regardless of score, never unranked',()=>{
 const companies=Array.from({length:20},(_,i)=>({...company,symbol:'S'+i,score:100-i*3}));
 expect(rankedVerificationScope(snapshot(companies),now)).toHaveLength(15);
 expect(verificationCandidates(snapshot(companies),now).map(x=>x.symbols[0])).toEqual(companies.slice(0,15).map(c=>c.symbol));
});
it('groups only unreviewed issues and covers every eligible issuer',()=>{
 const candidates=verificationCandidates(snapshot(Array.from({length:15},(_,i)=>({...company,symbol:'S'+i,score:95-i}))),now);
 const groups=groupVerificationCandidates(candidates,[{key:candidates[0].key}],now);
 expect(groups.flatMap(g=>g.symbols)).toEqual(candidates.slice(1).flatMap(g=>g.symbols));
 expect(groups.every(g=>g.symbols.length<=5)).toBe(true);
 expect(groups.flatMap(g=>g.memberKeys??[])).toHaveLength(14);
});

it("uses a smaller configurable top-N scope, never above 15",()=>{
 const companies=Array.from({length:20},(_,i)=>({...company,symbol:'S'+i,score:100-i*3}));
 expect(rankedVerificationScope(snapshot(companies),now,6)).toHaveLength(6);
 expect(verificationCandidates(snapshot(companies),now,6)).toHaveLength(6);
 expect(rankedVerificationScope(snapshot(companies),now,99)).toHaveLength(15);
});
