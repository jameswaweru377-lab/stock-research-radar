export type ChartQuoteInfo={bid:number;ask:number;asOf:string;source:string};
/** No stale, crossed or future quotes masquerading as live top-left values.
 * A small future clock-skew tolerance matches the stream validation. */
export function freshChartQuote(quote:ChartQuoteInfo|null|undefined,now:number,maxAge=15_000):quote is ChartQuoteInfo{
 if(!quote||!Number.isFinite(now)||!Number.isFinite(quote.bid)||!Number.isFinite(quote.ask)||quote.bid<=0||quote.ask<quote.bid)return false;
 const age=now-Date.parse(quote.asOf);
 return Number.isFinite(age)&&age>=-2000&&age<=maxAge;
}
