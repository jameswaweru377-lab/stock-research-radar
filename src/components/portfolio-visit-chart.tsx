"use client";
import {useState} from "react";
import {advancePortfolioValueSeries,portfolioValueObservation,projectPortfolioValueSeries,type PortfolioValueObservation} from "@/lib/portfolio-value-series";
import type {Holding} from "@/lib/personal-holdings";
import type {PortfolioDelayedReading} from "./portfolio-delayed-prices";
import {usePortfolioCurrency} from "./portfolio-currency";
import styles from "./personal-holdings.module.css";

const clock=new Intl.DateTimeFormat("en-GB",{timeZone:"Africa/Nairobi",hour:"2-digit",minute:"2-digit",hourCycle:"h23"});

export function PortfolioVisitChart({rows,reading}:{rows:readonly Holding[];reading:PortfolioDelayedReading}) {
  const {money}=usePortfolioCurrency();
  const [series,setSeries]=useState<readonly PortfolioValueObservation[]>([]);
  const next=advancePortfolioValueSeries(series,portfolioValueObservation(rows,reading.marks,reading.now));
  if(next!==series)setSeries(next);

  const {points,compared}=projectPortfolioValueSeries(next);
  if(points.length<2)return <div className={styles.visitChart} aria-label="Portfolio value this visit">
    <p className="d-note">This visit · Waiting for two comparable quotes.</p>
  </div>;

  const first=points[0],last=points[points.length-1];
  const values=points.map(point=>point.cents);
  const high=Math.max(...values),low=Math.min(...values);
  const line=points.map(point=>[
    3+594*(point.at-first.at)/(last.at-first.at),
    high===low ? 44 : 78-68*(point.cents-low)/(high-low),
  ].join(",")).join(" ");
  return <figure className={styles.visitChart}>
    <svg viewBox="0 0 600 88" preserveAspectRatio="none" role="img"
      aria-label={"Delayed value for "+compared+(compared===1?" holding":" holdings")+" priced at every point: "+money(first.cents)+" to "+money(last.cents)}>
      <line x1="0" x2="600" y1="81" y2="81" vectorEffect="non-scaling-stroke"/>
      <polyline points={line} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
    </svg>
    <figcaption>This visit <span><time dateTime={new Date(first.at).toISOString()}>{clock.format(first.at)}</time>–<time dateTime={new Date(last.at).toISOString()}>{clock.format(last.at)}</time> EAT</span></figcaption>
  </figure>;
}
