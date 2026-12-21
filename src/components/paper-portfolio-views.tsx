"use client";
import Link from "next/link";
import {CompanyLogo} from "./company-logo";
import {businessKind} from "../lib/business-color";
import type {Portfolio,PortfolioEvent} from "@/lib/paper-portfolio";
import type {usePaperMarket} from "./use-paper-session";
import type {useCompanyNames} from "./use-company-names";
import type {paperCosts} from "../lib/paper-costs";
import styles from "./paper-portfolio.module.css";

type Position=Portfolio["positions"][number];
type MoneyFormatter=(cents:number)=>string;
type NullableFormatter=(value:number|null)=>string;
type Costs=ReturnType<typeof paperCosts>|null;
type Market=ReturnType<typeof usePaperMarket>;
type Trade=Extract<PortfolioEvent,{kind:"fill"}>&{index:number};

export const day = (at: string) => new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Nairobi", day: "numeric", month: "long" }).format(new Date(at));

export function PaperAllocation({portfolio,shares,cashPercent,companies,named,usd,openOrder}:{portfolio:Portfolio;shares:{position:Position;percent:number}[];cashPercent:number;companies:ReturnType<typeof useCompanyNames>;named:(symbol:string)=>string;usd:MoneyFormatter;openOrder:()=>void}){
 return (
        <section className="d-col" aria-labelledby="money-map"><h2 id="money-map" className="d-h2">Where the money is</h2>
          <div className={styles.money}>{shares.map(({ position, percent: part }) => <div key={position.symbol} data-kind={businessKind(position.symbol, companies[position.symbol]?.sector ?? position.sector)} data-small={part < 8 || undefined} style={{ flexGrow: part }} title={named(position.symbol) + ", " + part.toFixed(1) + "%"}><span>{named(position.symbol)}</span><b>{part.toFixed(0)}%</b></div>)}
            {cashPercent > 0 && <div data-kind="good" data-small={cashPercent < 8 || undefined} style={{ flexGrow: cashPercent }} title={"Cash, " + usd(portfolio.cashCents)}><span>Cash, ready to use</span><div><b>{cashPercent.toFixed(0)}%</b>{cashPercent >= 25 && <small>{usd(portfolio.cashCents)}</small>}</div></div>}
            {!shares.length && <button type="button" className={styles.slot} onClick={openOrder}><span aria-hidden="true">+</span>Your first company goes here</button>}</div>
          <p className="d-note">{shares.length ? `${named(shares[0].position.symbol)} is the biggest holding, at ${shares[0].percent.toFixed(0)}% of the total. ` : "Everything is in cash. "}{usd(portfolio.cashCents)} is free to use.</p>
        </section>
 );
}

export function PaperHoldings({portfolio,market,costs,named,usd,amount,percent,tone,onSell}:{portfolio:Portfolio;market:Market;costs:Costs;named:(symbol:string)=>string;usd:MoneyFormatter;amount:NullableFormatter;percent:NullableFormatter;tone:(value:number|null)=>string|undefined;onSell:(position:Position)=>void}){
 return (
          <section className="d-col" aria-labelledby="holdings-heading"><h2 id="holdings-heading" className="d-h2">What you hold</h2>
            {portfolio.positions.length ? <div className="d-scroll" tabIndex={0} role="region" aria-label="Paper holdings table"><table className="d-table">
              <thead><tr><th scope="col">Company</th><th scope="col">Shares</th><th scope="col">Price</th><th scope="col">Worth</th><th scope="col">Today</th><th scope="col">Since you bought</th><th scope="col"><span className="sr-only">Trade</span></th></tr></thead>
              <tbody>{portfolio.positions.map(position => { const live = market.value?.positions.find(row => row.symbol === position.symbol), paid = costs?.averageCents[position.symbol], since = live?.priceCents != null && paid ? (live.priceCents / paid - 1) * 100 : null; return <tr key={position.symbol}>
                <th scope="row"><Link className="d-name" href={"/stocks/" + encodeURIComponent(position.symbol)}><CompanyLogo symbol={position.symbol} size={40}/><span><b>{named(position.symbol)}</b><small>{position.symbol}</small></span></Link></th>
                <td>{position.quantity}</td><td title={"Last recorded price " + usd(position.markCents)}>{amount(live?.priceCents ?? null)}</td><td>{amount(live?.valueCents ?? null)}</td><td data-tone={tone(live?.changePercent ?? null)}>{percent(live?.changePercent ?? null)}</td><td data-tone={tone(since)} title={paid ? "Average price paid " + usd(Math.round(paid)) : undefined}>{percent(since)}</td>
                <td><button type="button" className="control" onClick={()=>onSell(position)}>Sell</button></td></tr>; })}</tbody></table></div>
              : <p className="d-note">Nothing yet. Make a practice trade below to start.</p>}
          </section>
 );
}

export function PaperRecentTrades({trades,costs,wins,finished,named,usd}:{trades:Trade[];costs:Costs;wins:number;finished:number;named:(symbol:string)=>string;usd:MoneyFormatter}){
 return (
          <section className="d-col" aria-labelledby="latest-trades"><h2 id="latest-trades" className="d-h2">Latest practice trades</h2>
            {trades.length ? trades.map(trade => { const sale = costs?.sales.find(item => item.at === trade.at && item.symbol === trade.order.symbol && trade.order.side === "sell"); return <div key={trade.index} className="d-name"><CompanyLogo symbol={trade.order.symbol} size={40}/><span><b>{trade.order.side === "buy" ? "Bought" : "Sold"} {trade.order.quantity} {named(trade.order.symbol)}{sale && (sale.gainCents < 0 ? ", lost " : ", made ") + usd(Math.abs(sale.gainCents))}</b><small>{day(trade.at)} at {usd(trade.order.priceCents)}</small></span></div>; }) : <p className="d-note">No trades yet.</p>}
            {finished > 0 && <div className="d-block" data-kind="coin" data-soft><h3 className={styles.right}>You were right {wins} {wins === 1 ? "time" : "times"} in {finished}</h3><p>{finished} finished {finished === 1 ? "trade" : "trades"} so far.{finished < 30 ? " At least 30 are needed before this says much." : ""}</p></div>}
          </section>
 );
}
