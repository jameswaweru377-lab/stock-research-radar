import type {ReactNode} from "react";
import {CompanyLogo} from "./company-logo";
import {chartCompanyName} from "./chart-symbol-panel";
import type {MarketSessionState} from "../lib/studio/market-session";
type QuotePanel = {bid:string;ask:string;spread:string;updatedAt:string;source:string;status:"LIVE"|"SNAPSHOT"|"STALE"|"LAST"};
export function ChartInstrumentHeader({symbol,crypto=false,price,priceLabel,status,marketOpen,marketState,change,observation,actions,quote}:{symbol:string;crypto?:boolean;price:string;priceLabel:string;status:string;marketOpen:boolean;marketState?:MarketSessionState;change?:ReactNode;observation?:ReactNode;actions?:ReactNode;quote?:QuotePanel|null}){
 const name=chartCompanyName(symbol);
 return <header className="radar-pro-instrument">
  <div className="radar-pro-instrument-identity">{crypto?<span className="radar-crypto-mark" aria-hidden="true">{symbol==="BTC/USD"?"₿":symbol==="ETH/USD"?"Ξ":symbol.slice(0,1)}</span>:<CompanyLogo symbol={symbol} size={36}/>}<div><h1>{crypto?symbol+" Chart":name===symbol?symbol:name}</h1>{crypto&&<span className="radar-pro-name muted">{name}</span>}</div>{!crypto&&name!==symbol&&<strong className="radar-instrument-ticker">{symbol}</strong>}</div>
  <span className="radar-instrument-tag">{crypto?"24/7 spot":"US equity"}</span><span className="radar-instrument-provider">{crypto?"Alpaca US crypto":"Alpaca stock data"} · USD</span>
  <span className="radar-instrument-market" data-open={marketOpen}><i/>{crypto?status:marketState==="pre-market"?"Pre-market":marketState==="after-hours"?"After-hours":marketState==="overnight"?"Overnight session":marketState==="closed"?"Market closed":"Regular session open"}</span>
  <div className="radar-instrument-value"><strong>{price}</strong><small>{priceLabel}</small></div>{change&&<div className="radar-instrument-change">{change}</div>}{observation&&<div className="radar-instrument-observation">{observation}</div>}
  {crypto&&<div className="radar-instrument-quote-pair" aria-label="Live Bitcoin bid and ask quotes">
   <div className="radar-quote-box radar-quote-sell" title="Sell at the current best bid. Display only, no order is placed."><span>SELL · BID</span><strong>{quote?.bid??"—"}</strong><small>Best available bid</small></div>
   <div className="radar-quote-box radar-quote-buy" title="Buy at the current best ask. Display only, no order is placed."><span>BUY · ASK</span><strong>{quote?.ask??"—"}</strong><small>Best available ask</small></div>
   <div className="radar-quote-meta"><strong data-status={quote?.status??"STALE"}>{quote?.status??"WAITING"}</strong><span>{quote?"Spread "+quote.spread:"Waiting for quote feed"}</span><span>{quote?.source??"Alpaca US crypto"}</span><time>{quote?.updatedAt??"No quote received"}</time></div>
  </div>}
  <div className="radar-instrument-actions">{actions}</div>
 </header>;
}
