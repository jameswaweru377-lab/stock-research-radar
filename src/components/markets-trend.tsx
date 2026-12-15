/** Five actual completed daily observations. No interpolated or synthetic prices. */
export function MarketsTrend({points,symbol}:{points?:number[];symbol:string}){
 if(points?.length!==5||!points.every(Number.isFinite))return <span className="muted" title="Five completed sessions unavailable">Unavailable</span>;
 const low=Math.min(...points),span=Math.max(...points)-low;
 const line=points.map((p,i)=>(2+i*35)+","+(span?28-(p-low)*24/span:16)).join(" ");
 return <svg className="markets-trend" data-direction={points[4]<points[0]?"down":points[4]>points[0]?"up":"flat"} viewBox="0 0 144 32" width="144" height="32" role="img" aria-label={symbol+" five completed sessions"}><polygon points={"2,32 "+line+" 142,32"} fill="currentColor" opacity=".12"/><polyline points={line} fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round"/></svg>;
}
