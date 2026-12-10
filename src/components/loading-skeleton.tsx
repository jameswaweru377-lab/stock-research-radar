/** Grey placeholder rows shown while data loads, so the page keeps its shape. */
export function LoadingSkeleton({rows=5,label="Loading"}:{rows?:number;label?:string}){
  return <div className="radar-skeleton-rows" role="status" aria-label={label}>
    {Array.from({length:rows},(_,i)=><span key={i} className="radar-skeleton-row" style={{width:`${92-(i%3)*14}%`}}/>)}
    <span className="sr-only">{label}…</span>
  </div>;
}
