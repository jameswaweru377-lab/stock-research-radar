import type {ChartQuoteInfo} from "../lib/market/chart-quote-info";
import {freshChartQuote} from "../lib/market/chart-quote-info";
import {chartPrice} from "../lib/market/chart-viewport";
export function ChartQuoteStrip({quote,now}:{quote?:ChartQuoteInfo|null;now?:number}){
 if(now===undefined||!freshChartQuote(quote,now))return null;
 const spread=quote.ask-quote.bid;
 return <div className="radar-chart-quote-strip" aria-label="Informational bid, spread and ask" title={quote.source+" · "+quote.asOf+" · Market data only"}><span data-side="bid"><small>Bid</small><strong>{chartPrice(quote.bid)}</strong></span><span className="radar-quote-spread" title="Bid–ask spread in USD">{chartPrice(spread)}</span><span data-side="ask"><small>Ask</small><strong>{chartPrice(quote.ask)}</strong></span></div>;
}
