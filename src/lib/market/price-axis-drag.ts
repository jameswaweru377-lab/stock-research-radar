export type PriceAxisBounds={minT:number;maxT:number};
/** Scale around the visible midpoint in transformed coordinates. Linear USD
 * never crosses zero; log coordinates never reach overflow/underflow. */
export function dragPriceAxis(bounds:PriceAxisBounds,deltaY:number,height:number,log:boolean):PriceAxisBounds{
 const {minT,maxT}=bounds,span=maxT-minT;
 if(![minT,maxT,deltaY,height].every(Number.isFinite)||span<=0||height<=0)return bounds;
 const center=minT+span/2;
 const lowLimit=log?Math.log(1e-12):0,highLimit=log?Math.log(1e15):1e15;
 const minSpan=log?1e-8:Math.max(Math.abs(center)*1e-8,1e-12);
 const nextSpan=Math.min(highLimit-lowLimit,Math.max(minSpan,span*Math.exp(Math.max(-8,Math.min(8,deltaY/height*3)))));
 let low=center-nextSpan/2,high=center+nextSpan/2;
 if(low<lowLimit){high+=lowLimit-low;low=lowLimit;}
 if(high>highLimit){low-=high-highLimit;high=highLimit;}
 return {minT:Math.max(lowLimit,low),maxT:Math.min(highLimit,high)};
}
