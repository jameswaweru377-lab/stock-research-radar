import Link from "next/link";

export type PodiumItem={symbol:string;name:string;kind:string;note:string;score:number};
/** The three biggest cards at the top of a Ranked view: place, one plain line, score out of 100. */
export function RankedPodium({items}:{items:PodiumItem[]}){
 return <ol className="rk-podium" aria-label="Top three">{items.map((r,i)=><li key={r.symbol} data-kind={r.kind} data-place={i+1}><Link prefetch={false} href={"/stocks/"+encodeURIComponent(r.symbol)}>
  <span className="rk-podium-top"><b>{r.name}</b><i>{["1st","2nd","3rd"][i]}</i><small>{r.note}</small></span>
  <span className="rk-podium-score"><strong>{r.score}</strong> of 100</span></Link></li>)}</ol>;
}
