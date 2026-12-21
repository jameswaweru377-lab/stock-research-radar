import {describe,expect,it} from 'vitest';
import {secFilingEvents} from './luna-sec-events';
import {runLuna} from './luna';
import type {StudioSnapshot} from './types';

const now=new Date('2026-12-11T13:00:00Z');
const url=(n:string)=>'https://www.sec.gov/Archives/edgar/data/723125/00007231252600'+n+'/0000723125-26-00'+n+'-index.htm';
function company(symbol:string,businessFilings:unknown[],extra:Record<string,unknown>={}){
 return {symbol,name:symbol+' Inc',sector:'Tech',industry:'Semiconductors',performance:{},status:'researched',score:70,
  fundamentals:{symbol,asOf:'2026-08-28',revenueGrowth:48.9,profitGrowth:120,debtToAssets:0.2,pe:25,businessFilings,...extra}};
}
const snap=(companies:unknown[])=>({companies}) as unknown as StudioSnapshot;

describe('SEC 8-K events for Luna',()=>{
 it('turns a recent official filing into a labelled event with company context',()=>{
  const [event]=secFilingEvents(snap([company('MU',[{title:'Reported operating or financial results',filed:'2026-12-10',url:url('1234')}])]),now);
  expect(event.headline).toBe('MU SEC 8-K: Reported operating or financial results');
  expect(event.source).toBe('SEC EDGAR current report');
  expect(event.symbols).toEqual(['MU']);
  expect(event.summary).toContain('Only the item list is supplied, not the filing text');
  expect(event.summary).toContain('revenue growth 48.9%');
  expect(event.key).toMatch(/^[a-f0-9]{64}$/);
  expect(event).not.toHaveProperty('filedMs');
 });
 it('skips old filings, future dates and addresses outside SEC EDGAR',()=>{
  const rows=[{title:'Old',filed:'2026-12-01',url:url('1111')},{title:'Future',filed:'2026-12-12',url:url('2222')},{title:'Elsewhere',filed:'2026-12-10',url:'https://example.com/x-index.htm'}];
  expect(secFilingEvents(snap([company('MU',rows)]),now)).toEqual([]);
 });
 it('lists newest filings first and caps the list',()=>{
  const rows=['1201','1202','1203'].map((n,i)=>({title:'Item '+n,filed:'2026-12-'+String(9+i).padStart(2,'0'),url:url(n)}));
  const events=secFilingEvents(snap([company('MU',rows)]),now,3,2);
  expect(events.map(e=>e.headline)).toEqual(['MU SEC 8-K: Item 1203','MU SEC 8-K: Item 1202']);
 });
 it('offers official filings to the budget store before news headlines',async()=>{
  const [official]=secFilingEvents(snap([company('MU',[{title:'Material agreement entered into',filed:'2026-12-10',url:url('3333')}])]),now);
  const feed={status:'ok',retrievedAt:'2026-12-11T12:55:00Z',items:[{id:'n1',headline:'ANF reports results and raises guidance',summary:'x',publishedAt:'2026-12-11T10:00:00Z',source:'Wire',symbols:['ANF'],category:'earnings',material:true}]};
  let offered:string[]=[];
  await runLuna(feed,now,async keys=>{offered=keys;return null;},async()=>null,async()=>{},'automatic',[],[official]);
  expect(offered[0]).toBe(official.key);
  expect(offered).toHaveLength(2);
 });
});
