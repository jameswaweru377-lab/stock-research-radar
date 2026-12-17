import type {ReactNode} from "react";
import {againstPeers,marginsAndGrowth,yearRange} from "../lib/market/stock-extras";

const usd=(n:number)=>"$"+n.toLocaleString("en-US",{minimumFractionDigits:2,maximumFractionDigits:2});
const pct=(n:number,sign=true)=>(sign&&n>0?"+":n<0?"−":"")+Math.abs(n).toFixed(1)+"%";
const tone=(n:number)=>n>0?"up":n<0?"down":undefined;
function Block({title,note,children}:{title:string;note:string;children:ReactNode}){
 return <section className="stock-extra"><h3>{title}</h3>{children}<small className="muted">{note}</small></section>;
}

/** Where the price sits between the lowest and highest price of the last year. */
export function YearRangeCard({bars,price}:{bars:{high:number;low:number}[];price:number|null}){
 const r=yearRange(bars,price);
 if(!r||price===null)return null;
 return <Block title="Past year" note={`From ${r.days} daily sessions. Describes the past.`}>
  <p className="stock-extra-lead"><b>{usd(price)}</b> is {pct(r.fromHigh)} from the year high</p>
  <div className="stock-extra-track" role="img" aria-label={`Price ${usd(price)} between low ${usd(r.low)} and high ${usd(r.high)}`}><i style={{left:r.at+"%"}}/></div>
  <div className="stock-extra-ends"><span>Low <b>{usd(r.low)}</b></span><span>High <b>{usd(r.high)}</b></span></div>
 </Block>;
}

/** Sales growth, profit growth and profit margin from the latest reported year. */
export function GrowthCard({rows}:{rows:{date:string;revenue?:number;netIncome?:number}[]}){
 const m=marginsAndGrowth(rows);
 if(!m)return null;
 const tiles:[string,number|null,boolean][]=[["Sales growth",m.growth,true],["Profit growth",m.profitGrowth,true],["Profit margin",m.margin,false]];
 return <Block title="How the business is doing" note={`Year ending ${m.date}, from SEC filings. Profit growth is left out when last year had no profit.`}>
  <div className="stock-extra-tiles">{tiles.map(([label,v,signed])=><div key={label}><small>{label}</small><b data-tone={v===null||!signed?undefined:tone(v)}>{v===null?"—":pct(v,signed)}</b></div>)}</div>
 </Block>;
}

/** Today's move against the middle move of similar companies. */
export function PeerSummaryCard({own,peers,basis}:{own:number|null|undefined;peers:(number|null|undefined)[];basis:string}){
 const r=againstPeers(own,peers);
 if(!r||own==null)return null;
 return <Block title="Against similar companies today" note={`${basis}. Based on the last completed session.`}>
  <div className="stock-extra-tiles">
   <div><small>This stock</small><b data-tone={tone(own)}>{pct(own)}</b></div>
   <div><small>Middle of peers</small><b data-tone={tone(r.median)}>{pct(r.median)}</b></div>
   <div><small>Moved more than</small><b>{r.ahead} of {r.of}</b></div>
  </div>
 </Block>;
}
