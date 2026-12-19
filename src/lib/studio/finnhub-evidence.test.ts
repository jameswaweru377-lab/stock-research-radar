import {describe, expect, it} from 'vitest';
import {finnhubCategories, normalizeFinnhub, type FinnhubCategory} from './finnhub-evidence';

const now = new Date('2026-11-30T20:00:00Z');
const unix = (value: string)=>Date.parse(value)/1000;
const normalize = (category: FinnhubCategory, raw: unknown)=>normalizeFinnhub(category,raw,'AAPL',now);
const field = (row: NonNullable<ReturnType<typeof normalize>>['rows'][number], label: string)=>row.fields.find(f=>f.label===label)?.value;

describe('Finnhub evidence normalization',()=>{
 it('uses a fixed list of documented non-premium endpoint categories',()=>{
  expect(finnhubCategories).toHaveLength(11);
  expect(finnhubCategories).not.toContain('price-target');
  expect(finnhubCategories).not.toContain('candles');
 });
 it('checks profile identity, preserves missing dates and currency, and excludes private/raw fields',()=>{
  const raw={ticker:'AAPL',name:'Apple',country:'US',currency:'USD',exchange:'NASDAQ',ipo:'1980-12-12',phone:'not needed',logo:'https://image.example',marketCapitalization:500,shareOutstanding:200};
  const normalized=normalize('profile',raw);
  expect(normalized?.asOf).toBeNull();
  expect(field(normalized!.rows[0],'Reporting currency')).toBe('USD');
  expect(field(normalized!.rows[0],'IPO date')).toBe('1980-12-12');
  expect(JSON.stringify(normalized)).not.toContain('not needed');
  expect(normalize('profile',{...raw,ticker:'OTHER'})).toBeNull();
 });
 it('keeps financial metrics distinct, omits unsupported units and never turns missing into zero',()=>{
  const raw={symbol:'AAPL',metricType:'all',metric:{beta:1.2,peTTM:null,netProfitMarginTTM:0,arbitraryMetric:999,'52WeekHigh':100,'52WeekHighDate':'2026-11-27'},series:{annual:{currentRatio:[{period:'2026-09-30',v:1.5},{period:'2027-01-01',v:2}],netMargin:[{period:'2026-09-30',v:0.25}]}}};
  const result=normalize('metrics',raw)!;
  const metrics=result.rows[0];
  expect(field(metrics,'Beta')).toBe(1.2);
  expect(field(metrics,'P/E TTM')).toBeNull();
  expect(field(metrics,'Net profit margin TTM')).toBe(0);
  expect(JSON.stringify(result)).not.toContain('arbitraryMetric');
  expect(JSON.stringify(result)).not.toContain('2027-01-01');
  expect(result.asOf).toBeNull();
  expect(normalize('metrics',{...raw,symbol:'MSFT'})).toBeNull();
 });
 it('bounds quarterly surprises, rejects future and foreign periods, and retains zero and missing',()=>{
  const valid={symbol:'AAPL',actual:0,estimate:1,period:'2026-09-30',quarter:3,year:2026,surprise:-1,surprisePercent:-100};
  const result=normalize('eps-surprises',[valid,{...valid,period:'2026-06-30',actual:null,surprise:null,surprisePercent:null},{...valid,symbol:'MSFT'},{...valid,period:'2027-03-31'}])!;
  expect(result.status).toBe('partial');
  expect(result.rows).toHaveLength(2);
  expect(field(result.rows[0],'Actual EPS')).toBe(0);
  expect(field(result.rows[1],'Actual EPS')).toBeNull();
  expect(result.asOf).toBe('2026-09-30');
  expect(normalize('eps-surprises',[{...valid,symbol:'MSFT'}])).toBeNull();
 });
 it('uses only a present, nonfuture quote timestamp and validates price ranges',()=>{
  const raw={c:100,h:101,l:99,o:99.5,pc:98,d:2,dp:2.04,t:unix('2026-11-30T19:59:00Z')};
  expect(normalize('quote',raw)?.asOf).toBe('2026-11-30T19:59:00.000Z');
  expect(normalize('quote',{...raw,t:unix('2026-11-27T21:00:00Z')})?.status).toBe('stale');
  expect(normalize('quote',{...raw,t:unix('2026-12-01T00:00:00Z')})).toBeNull();
  expect(normalize('quote',{...raw,t:0})).toBeNull();
  expect(normalize('quote',{...raw,c:0})).toBeNull();
  expect(normalize('quote',{...raw,h:90,l:99})).toBeNull();
 });
 it('normalizes only issuer-linked, recent news with safe original links; never includes full text or image',()=>{
  const valid={id:1,related:'AAPL,MSFT',datetime:unix('2026-11-30T18:00:00Z'),headline:'Example headline',source:'Publisher',url:'https://publisher.example/article',summary:'licensed text',image:'https://image.example'};
  const result=normalize('company-news',[valid,{...valid,id:2,related:'AAPLX'},{...valid,id:3,url:'javascript:alert(1)'},{...valid,id:4,datetime:unix('2026-12-01T00:00:00Z')},valid])!;
  expect(result.status).toBe('partial');
  expect(result.rows).toHaveLength(1);
  expect(result.rows[0].url).toBe(valid.url);
  expect(JSON.stringify(result)).not.toContain('licensed text');
  expect(JSON.stringify(result)).not.toContain('image.example');
  expect(normalize('market-news',[{...valid,related:''}])?.rows).toHaveLength(1);
  expect(normalize('company-news',[])?.status).toBe('empty');
 });
 it('uses disclosed insider transaction code, filing date and signed change without assuming purchases',()=>{
  const raw={symbol:'AAPL',data:[{name:'Example Insider',share:10,change:3,filingDate:'2026-11-27',transactionDate:'2026-11-25',transactionCode:'M',transactionPrice:0},{name:'Future',share:10,change:-3,filingDate:'2026-12-01',transactionDate:'2026-11-25',transactionCode:'S'}]};
  const result=normalize('insider-transactions',raw)!;
  expect(result.rows).toHaveLength(1);
  expect(result.asOf).toBe('2026-11-27');
  expect(field(result.rows[0],'Transaction code')).toBe('M');
  expect(field(result.rows[0],'Shares changed')).toBe(3);
  expect(JSON.stringify(result)).not.toContain('Future');
  expect(normalize('insider-transactions',{...raw,symbol:'MSFT'})).toBeNull();
 });
 it('validates monthly insider sentiment and deduplicates peer symbols without claiming they are verified peers',()=>{
  const sentiment={symbol:'AAPL',data:[{symbol:'AAPL',year:2026,month:10,change:-20,mspr:-25},{symbol:'AAPL',year:2026,month:13,change:0,mspr:0},{symbol:'AAPL',year:2026,month:9,change:1,mspr:101}]};
  expect(normalize('insider-sentiment',sentiment)?.rows).toHaveLength(1);
  expect(normalize('peers',['AAPL','MSFT','MSFT','GOOG','javascript:alert(1)'])?.rows.map(r=>r.label)).toEqual(['MSFT','GOOG']);
  expect(normalize('peers',['MSFT'])?.asOf).toBeNull();
 });
 it('keeps estimated dates separate from reported observations and filters unrelated IPO venues',()=>{
  const event={symbol:'AAPL',date:'2026-12-05',year:2026,quarter:4,hour:'amc',epsActual:4,epsEstimate:3,revenueActual:10};
  const earnings=normalize('earnings-calendar',{earningsCalendar:[event,...Array(300).fill({...event,symbol:'MSFT'})]})!;
  expect(earnings.status).toBe('ok');
  expect(earnings.rows).toHaveLength(1);
  expect(earnings.asOf).toBeNull();
  expect(field(earnings.rows[0],'Actual EPS')).toBeNull();
  expect(field(earnings.rows[0],'Estimated EPS')).toBe(3);
  const ipo={date:'2026-12-04',symbol:'TEST',name:'Example IPO',exchange:'NASDAQ Global',status:'expected',numberOfShares:200,price:'10.00-12.00'};
  const ipos=normalize('ipo-calendar',{ipoCalendar:[ipo,{...ipo,symbol:'OTHER',exchange:'LSE'},{...ipo,symbol:'PAST',date:'2025-01-01'}]})!;
  expect(ipos.rows).toHaveLength(1);
  expect(ipos.asOf).toBeNull();
  expect(field(ipos.rows[0],'Status')).toBe('expected');
  // A busy fortnight must not push the upcoming deals off the end of the list.
  const busy=Array.from({length:30},(_,i)=>({...ipo,symbol:'IPO'+String.fromCharCode(65+(i%26))+(i<26?'':'X'),date:i<25?'2026-11-'+String(20+(i%10)).padStart(2,'0'):'2026-12-1'+(i-25)}));
  const kept=normalize('ipo-calendar',{ipoCalendar:busy})!;
  expect(kept.rows.map(r=>r.date)).toContain('2026-12-14');
 });
 it('rejects oversized data and ambiguous error payloads',()=>{
  expect(normalize('peers',Array(1001).fill('MSFT'))).toBeNull();
  expect(normalize('metrics',{error:'unauthorized'})).toBeNull();
  expect(normalize('ipo-calendar',{ipoCalendar:[{}]})).toBeNull();
 });
});
