"use client";
import {ChartTerm} from "./copilot/glossary";
import {memo} from "react";
import {useCalmFields} from "./use-calm-fields";
import type {ChartQuoteInfo} from "../lib/market/chart-quote-info";
import {freshChartQuote} from "../lib/market/chart-quote-info";
import {chartPrice} from "../lib/market/chart-viewport";
export const ChartQuoteStrip=memo(function ChartQuoteStrip({quote,now}:{quote?:ChartQuoteInfo|null;now?:number}){
 const fresh=now!==undefined&&freshChartQuote(quote,now);
 const value=useCalmFields({bid:fresh?quote.bid:undefined,ask:fresh?quote.ask:undefined,asOf:fresh?quote.asOf:undefined,source:fresh?quote.source:undefined});
 if(value.bid===undefined||value.ask===undefined)return null;
 const spread=value.ask-value.bid;
 const stale=now===undefined||!freshChartQuote({bid:value.bid,ask:value.ask,asOf:value.asOf??"",source:value.source??""},now);
 return <div className="radar-chart-quote-strip" aria-label="Informational bid, spread and ask" title={(stale?"Last observed · ":"")+(value.source??"")+" · "+value.asOf+" · Market data only"}><span data-side="bid"><small>{stale?"Last bid":"Bid"}</small><strong>{chartPrice(value.bid)}</strong></span><span className="radar-quote-spread" title="Bid–ask spread in USD"><ChartTerm term="Spread">{chartPrice(spread)}</ChartTerm></span><span data-side="ask"><small>{stale?"Last ask":"Ask"}</small><strong>{chartPrice(value.ask)}</strong></span></div>;
});
