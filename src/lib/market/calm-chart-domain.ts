export type Bounds={low:number;high:number};
/** Hold the live auto-scale while the actual observations fit. Expand before
 * clipping any wick, and recenter once the visible range contracts materially.
 * This changes only presentation, never candle prices or feed freshness. */
export function calmChartDomain(previous:Bounds|null,requested:Bounds,actual:Bounds):Bounds{
 if(!previous||!Number.isFinite(previous.low)||!Number.isFinite(previous.high)||previous.high<=previous.low)return requested;
 const span=previous.high-previous.low,nextSpan=requested.high-requested.low;
 if(nextSpan<span*.55||nextSpan>span*1.8)return requested;
 if(actual.low>=previous.low&&actual.high<=previous.high)return previous;
 return {low:Math.min(previous.low,requested.low),high:Math.max(previous.high,requested.high)};
}
