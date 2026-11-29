import {expect,it} from 'vitest';
import {parseTargetBand,parseCalls,evaluateCalls} from './sentisense-data';
const now=new Date('2026-11-29T12:00:00Z');
it('validates matching targets and timestamps without using preview rating zeros',()=>{
 const data={ticker:'AAPL',targetLow:100,targetMean:150,targetHigh:200,numberOfAnalysts:12,updatedAt:'2026-11-01T00:00:00Z',currentPrice:140};
 expect(parseTargetBand({isPreview:true,data},'AAPL',now)?.mean).toBe(150);
 expect(parseTargetBand({data:{...data,targetMean:250}},'AAPL',now)).toBeNull();
 expect(parseTargetBand({data},'MSFT',now)).toBeNull();
});
it('only accepts dated split-adjusted, sourced individual calls and excludes conflicting reports',()=>{
 const call={ticker:'AAPL',publishedDate:'2024-01-01',adjPriceTarget:100,newsUrl:'https://example.com/report'};
 expect(parseCalls({data:[call,call]},'AAPL',now)).toHaveLength(1);
 expect(parseCalls({data:[call,{...call,adjPriceTarget:110}]},'AAPL',now)).toHaveLength(0);
 expect(parseCalls({data:[{...call,adjPriceTarget:null,priceTarget:100}]},'AAPL',now)).toHaveLength(0);
});
it('uses completed 365-day outcomes and suppresses rates below five observations',()=>{
 const calls=[1,2,3,4,5].map(n=>({date:'2024-01-0'+n,target:100,url:'https://example.com/'}));
 const prices=[{date:'2025-01-04',close:105},{date:'2025-01-05',close:120}];
 expect(evaluateCalls(calls,prices,now)).toEqual({evaluated:5,hits:5,rate:100,meanErrorPercent:5});
 expect(evaluateCalls(calls.slice(0,1),prices,now).rate).toBeNull();
 expect(evaluateCalls([{...calls[0],date:'2026-01-01'}],prices,now).evaluated).toBe(0);
});
