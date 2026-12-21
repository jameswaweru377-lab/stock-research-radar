import { describe, it, expect } from 'vitest';
import { candidateEvents, makeRequest, parseResponse, runLuna } from './luna';
const now=new Date('2026-11-29T11:00:00Z');
const event={id:'1',headline:'CEO resigns',summary:'Issuer announces a leadership change.',publishedAt:'2026-11-29T10:00:00Z',source:'Publisher',url:null,symbols:['ABC'],category:'leadership',material:true};
describe('optional Luna contributor',()=>{
 it('selects recent unique material events with verified issuer tags',()=>{
 const candidates=candidateEvents({status:'ok',retrievedAt:now.toISOString(),items:[event,{...event,id:'2'},{...event,id:'3',headline:'Old',publishedAt:'2026-11-25T00:00:00Z'},{...event,id:'4',headline:'Uncorroborated',unconfirmedSymbols:['ABC']}]},now);
 expect(candidates).toHaveLength(1);expect(candidates[0].symbols).toEqual(['ABC']);
 });
 it('rejects promotional and routine headlines before AI review',()=>{
 const candidates=candidateEvents({status:'ok',retrievedAt:now.toISOString(),items:[
  event,{...event,id:'2',headline:'Three stocks to buy including ABC',material:true},
  {...event,id:'3',headline:'Routine corporate update',material:false,category:'corporate'},
 ]},now);
 expect(candidates.map(x=>x.headline)).toEqual(['CEO resigns']);
 });
 it('builds only a bounded fixed-model text request without tools',()=>{
 const request=makeRequest(candidateEvents({status:'ok',retrievedAt:now.toISOString(),items:[event]},now)[0]);
 expect(request.model).toBe('gpt-6-luna');expect(request.max_output_tokens).toBe(500);expect(request.store).toBe(false);expect(request.tools).toEqual([]);
 expect(Buffer.byteLength(JSON.stringify(request))).toBeLessThanOrEqual(3000);
 });
 it('keeps local grouping and compact display metadata out of the model input',()=>{
 const candidate=candidateEvents({status:'ok',retrievedAt:now.toISOString(),items:[event]},now)[0];
 const request=makeRequest({...candidate,memberKeys:['local-member'],compactSummary:'Local display summary'},now);
 const payload=JSON.parse(request.input);
 expect(payload).not.toHaveProperty('memberKeys');
 expect(payload).not.toHaveProperty('compactSummary');
 expect(payload).toMatchObject({key:candidate.key,headline:candidate.headline,summary:candidate.summary,symbols:['ABC'],publicationAgeMinutes:60});
 expect(request.reasoning.effort).toBe('none');
 });
 it('never makes a model call without an accepted persistent reservation',async()=>{
 let called=0;const result=await runLuna({status:'ok',retrievedAt:now.toISOString(),items:[event]},now,async()=>null,async()=>{called++;return null},async()=>{});
 expect(result).toBe('no-permit');expect(called).toBe(0);
 });
 it('rejects malformed, incomplete and over-limit responses',()=>{
 expect(parseResponse({status:'incomplete'})).toBeNull();expect(parseResponse({status:'completed',usage:{input_tokens:5000,output_tokens:1},output:[]})).toBeNull();
 });
});
it('persists a grounded structured draft only after a valid reservation',async()=>{
 const feed={status:'ok',retrievedAt:now.toISOString(),items:[event]};
 let saved:unknown=null;const result=await runLuna(feed,now,async keys=>keys[0],async()=>({status:'completed',usage:{input_tokens:1000,output_tokens:100},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({impact:'Leadership uncertainty',risk:'Succession risk',question:'Is there an official succession plan?'})}]}]}),async report=>{saved=report});
 expect(result).toBe('completed');expect(saved).toMatchObject({headline:'CEO resigns',symbols:['ABC'],risk:'Succession risk'});
});

it('supplies a server-derived UTC reference and actual publication age',()=>{
 const request=makeRequest(candidateEvents({status:'ok',retrievedAt:now.toISOString(),items:[event]},now)[0],now);
 expect(request.instructions).toContain('2026-11-29T11:00:00.000Z');
 expect(JSON.parse(request.input).publicationAgeMinutes).toBe(60);
 expect(request.instructions).toContain('not a future date');
});
it('automatic mode ignores routine and stale items before reserving',async()=>{
 const feed={status:'ok',retrievedAt:now.toISOString(),items:[{...event,material:false,category:'corporate',headline:'Routine corporate update'},{...event,publishedAt:'2026-11-27T10:00:00Z'}]};
 let reservations=0;
 expect(await runLuna(feed,now,async()=>{reservations++;return null},async()=>null,async()=>{},'automatic')).toBe('no-events');
 expect(reservations).toBe(0);
});
it('automatic mode accepts a fresh material event and respects the ledger',async()=>{
 let calls=0;
 const result=await runLuna({status:'ok',retrievedAt:now.toISOString(),items:[event]},now,async()=>null,async()=>{calls++;return null},async()=>{},'automatic');
 expect(result).toBe('no-permit');expect(calls).toBe(0);
});

it('prioritizes material news over shortlist verification and shares the same reservation',async()=>{
 const feed={status:'ok',retrievedAt:now.toISOString(),items:[event]};
 const audit={key:'a'.repeat(64),headline:'ABC evidence review',summary:'Limited peer coverage',publishedAt:now.toISOString(),source:'Radar evidence snapshot',symbols:['ABC'],kind:'verification' as const};
 let keys:string[]=[];
 await runLuna(feed,now,async k=>{keys=k;return null},async()=>null,async()=>{},'automatic',[audit]);
 expect(keys).toHaveLength(2);expect(keys[1]).toBe(audit.key);
});
it('uses verification fallback when no material news qualifies',async()=>{
 const audit={key:'a'.repeat(64),headline:'ABC evidence review',summary:'Limited peer coverage',publishedAt:now.toISOString(),source:'Radar evidence snapshot',symbols:['ABC'],kind:'verification' as const};
 const result=await runLuna({status:'ok',retrievedAt:now.toISOString(),items:[]},now,async keys=>keys[0],async request=>{expect(request.instructions).toContain('unverified research suggestions');return {status:'completed',usage:{input_tokens:100,output_tokens:100},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({impact:'Missing peers',risk:'Coverage limited',question:'Check official filings'})}]}]}},async report=>{expect(report.kind).toBe('verification')},'automatic',[audit]);
 expect(result).toBe('completed');
});

it('explicit shortlist review selects only verification, never unrelated news',async()=>{
 const audit={key:'b'.repeat(64),headline:'ABC shortlist evidence review',summary:'Limited peer coverage',publishedAt:now.toISOString(),source:'Radar evidence snapshot',symbols:['ABC'],kind:'verification' as const};
 let keys:string[]=[];
 await runLuna({status:'ok',retrievedAt:now.toISOString(),items:[event]},now,async k=>{keys=k;return null},async()=>null,async()=>{},'verification',[audit]);
 expect(keys).toEqual([audit.key]);
});

it('validates a structured review for every grouped ticker',()=>{
 const raw=(reviews:unknown[])=>({status:'completed',usage:{input_tokens:500,output_tokens:200},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({reviews})}]}]});
 const a={symbol:'ABC',impact:'Peer evidence missing',risk:'Unverified',question:'Check filings?'},b={...a,symbol:'XYZ'};
 expect(parseResponse(raw([a,b]),['ABC','XYZ'])?.impact).toContain('XYZ:');
 expect(parseResponse(raw([a]),['ABC','XYZ'])).toBeNull();
 expect(parseResponse(raw([a,a]),['ABC','XYZ'])).toBeNull();
});

it('retains only syntactically valid peer nominations as unverified suggestions',()=>{
 const raw=(peers:unknown)=>({status:'completed',usage:{input_tokens:500,output_tokens:200},output:[{type:'message',content:[{type:'output_text',text:JSON.stringify({reviews:[{symbol:'ABC',impact:'Missing peers',risk:'Unknown',question:'Check sources',peers}]})}]}]});
 expect(parseResponse(raw(['XYZ','QRS','XYZ']),['ABC'])?.peerSuggestions).toEqual([{symbol:'ABC',peers:['XYZ','QRS']}]);
 expect(parseResponse(raw(['https://bad.example']),['ABC'])?.peerSuggestions).toBeUndefined();
});
