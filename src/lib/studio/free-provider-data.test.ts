import {expect,it} from 'vitest';
import {parseRecommendations,parseEarnings,recommendationCount,ratingSplit,consensusLabel} from './free-provider-data';
const now=new Date('2026-11-29');
const r={symbol:'AAPL',period:'2026-11-01',strongBuy:5,buy:2,hold:3,sell:1,strongSell:0};
it('accepts dated history, preserves count and rejects wrong ticker, future dates and malformed values',()=>{expect(recommendationCount(parseRecommendations([r],'AAPL',now)[0])).toBe(11);for(const rows of [[{...r,symbol:'MSFT'}],[{...r,period:'2026-12-01'}],[{...r,buy:-1}],[{...r,hold:'3'}]])expect(parseRecommendations(rows,'AAPL',now)).toEqual([])});
it('skips a bad row instead of discarding the good months',()=>{
 const older={...r,period:'2026-10-01',buy:4};
 expect(parseRecommendations([{...r,buy:-1},older,{...r,period:'2026-12-01'},{...r,symbol:'MSFT'},null],'AAPL',now).map(x=>x.period)).toEqual(['2026-10-01']);
 expect(parseRecommendations([older,r],'AAPL',now).map(x=>x.period)).toEqual(['2026-11-01','2026-10-01']);
});
it('keeps an exact repeated month once and drops a month that repeats with different counts',()=>{
 expect(parseRecommendations([r,r],'AAPL',now)).toHaveLength(1);
 expect(parseRecommendations([r,{...r,buy:9},{...r,period:'2026-10-01'}],'AAPL',now).map(x=>x.period)).toEqual(['2026-10-01']);
});
it('splits ratings the way Google Finance shows them and names the leading view',()=>{
 const nvda={period:'2026-12-01',strongBuy:20,buy:15,hold:9,sell:1,strongSell:0};
 expect(ratingSplit(nvda)).toEqual({buy:35,hold:9,sell:1,total:45});
 expect(consensusLabel(nvda)).toBe('Buy');
 expect(consensusLabel({...nvda,strongBuy:0,buy:2,hold:5})).toBe('Hold');
 expect(consensusLabel({...nvda,strongBuy:0,buy:3,hold:3,sell:0})).toBeNull();
 expect(consensusLabel({period:'2026-12-01',strongBuy:0,buy:0,hold:0,sell:0,strongSell:0})).toBeNull();
});
it('does not invent EPS estimates or treat quota messages as data',()=>{expect(parseEarnings({symbol:'AAPL',quarterlyEarnings:[{fiscalDateEnding:'2026-09-30',reportedDate:'2026-10-30',estimatedEPS:'None',reportedEPS:'1.2'}]},'AAPL',now)[0]).toEqual({fiscalDate:'2026-09-30',reportedDate:'2026-10-30',estimate:null,reported:1.2});expect(parseEarnings({Note:'quota'},'AAPL',now)).toEqual([])});
