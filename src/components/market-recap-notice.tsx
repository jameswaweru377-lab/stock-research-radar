import styles from "./notification-center.module.css";

type Move = {symbol:string; change:number};
const percent = new Intl.NumberFormat("en-US",{
  style:"percent", signDisplay:"exceptZero", maximumFractionDigits:2,
});
const ticker = /^[A-Z][A-Z0-9.-]{0,14}$/;

function readMoves(input:unknown,limit:number,sign?:1|-1):Move[] | null {
  if (!Array.isArray(input) || input.length > limit) return null;
  const moves:Move[] = [];
  for (const row of input) {
    if (!row || typeof row !== "object") return null;
    const {symbol, change} = row as Partial<Move>;
    if (typeof symbol !== "string" || !ticker.test(symbol) || typeof change !== "number" ||
        !Number.isFinite(change) || (sign !== undefined && Math.sign(change) !== sign)) return null;
    moves.push({symbol,change});
  }
  return moves;
}

export function MarketRecapBody({body,data}:{body:string; data:{gainers?:unknown;losers?:unknown;watchlist?:unknown}}) {
  const gainers=readMoves(data.gainers,5,1),losers=readMoves(data.losers,5,-1),watchlist=readMoves(data.watchlist,25);
  // Keep the existing session/feed and coverage notes. Unknown or older formats keep the full saved text.
  const coverage=/^Gainers: [^;\n]+; Losers: [^;\n]+; Watchlist: [^\n]+?\.\s+(.+)$/.exec(body)?.[1];
  if (!gainers || !losers || !watchlist || !coverage) return <p>{body}</p>;
  const groups=[["Gainers",gainers],["Losers",losers],["Watchlist",watchlist]] as const;
  const scale=Math.max(0,...[...gainers,...losers,...watchlist].map(row=>Math.abs(row.change)));
  return <>
    <dl className={styles.recapRows}>
      {groups.map(([label,moves])=><div key={label} className={styles.recapRow}>
        <dt>{label}</dt>
        <dd>{moves.length ? moves.map(({symbol,change},index)=><span key={symbol+":"+index} className={styles.recapMove}>
          <strong>{symbol}</strong> <span data-direction={change>0?"up":change<0?"down":"flat"}>{percent.format(change/100)}</span>
          <span className={styles.recapBar} data-recap-bar={change>0?"up":change<0?"down":"flat"} aria-hidden="true">
            <i style={{width:scale>0?((Math.abs(change)/scale)*100)+"%":"0%"}}/>
          </span>
        </span>) : "None reported"}</dd>
      </div>)}
    </dl>
    <p className={styles.recapCoverage}>{coverage}</p>
  </>;
}
