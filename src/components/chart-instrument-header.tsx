import type {ReactNode} from "react";
import {CompanyLogo} from "./company-logo";
import {chartCompanyName} from "./chart-symbol-panel";
export function ChartInstrumentHeader({symbol,crypto=false,price,priceLabel,status,marketOpen,change,observation,actions}:{symbol:string;crypto?:boolean;price:string;priceLabel:string;status:string;marketOpen:boolean;change?:ReactNode;observation?:ReactNode;actions?:ReactNode}){
 const name=chartCompanyName(symbol);
 return <header className="radar-pro-instrument">
  <div className="radar-pro-instrument-identity">{crypto?<span className="radar-crypto-mark" aria-hidden="true">{symbol==="BTC/USD"?"₿":symbol==="ETH/USD"?"Ξ":symbol.slice(0,1)}</span>:<CompanyLogo symbol={symbol} size={36}/>}<div><h1>{crypto?symbol+" Chart":name===symbol?symbol:name}</h1>{crypto&&<span className="radar-pro-name muted">{name}</span>}</div>{!crypto&&name!==symbol&&<strong className="radar-instrument-ticker">{symbol}</strong>}</div>
  <span className="radar-instrument-tag">{crypto?"24/7 spot":"US equity"}</span><span className="radar-instrument-provider">{crypto?"Alpaca US crypto":"Alpaca IEX"} · USD</span>
  <span className="radar-instrument-market" data-open={marketOpen}><i/>{crypto?status:marketOpen?"Regular session open":"Regular session closed"}</span>
  <div className="radar-instrument-value"><strong>{price}</strong><small>{priceLabel}</small></div>{change&&<div className="radar-instrument-change">{change}</div>}{observation&&<div className="radar-instrument-observation">{observation}</div>}
  <div className="radar-instrument-actions">{actions}</div>
 </header>;
}
