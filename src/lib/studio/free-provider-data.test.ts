import {expect,it} from 'vitest';
import {parseRecommendations,parseEarnings,recommendationCount} from './free-provider-data';
const now=new Date('2026-11-29');
const r={symbol:'AAPL',period:'2026-11-01',strongBuy:5,buy:2,hold:3,sell:1,strongSell:0};
it('accepts dated history, preserves count and rejects wrong ticker, duplicate dates, future dates and malformed values',()=>{expect(recommendationCount(parseRecommendations([r],'AAPL',now)[0])).toBe(11);for(const rows of [[r,r],[{...r,symbol:'MSFT'}],[{...r,period:'2026-12-01'}],[{...r,buy:-1}]])expect(parseRecommendations(rows,'AAPL',now)).toEqual([])});
it('does not invent EPS estimates or treat quota messages as data',()=>{expect(parseEarnings({symbol:'AAPL',quarterlyEarnings:[{fiscalDateEnding:'2026-09-30',reportedDate:'2026-10-30',estimatedEPS:'None',reportedEPS:'1.2'}]},'AAPL',now)[0]).toEqual({fiscalDate:'2026-09-30',reportedDate:'2026-10-30',estimate:null,reported:1.2});expect(parseEarnings({Note:'quota'},'AAPL',now)).toEqual([])});
