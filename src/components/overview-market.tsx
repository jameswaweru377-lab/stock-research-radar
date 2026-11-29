"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { CompanyLogo } from "./company-logo";
import { usd } from "@/lib/data/format";
import { OverviewIcon } from "./overview-icon";
import { readQuoteSnapshot, type QuoteSnapshot } from "./overview-data";
import styles from "./overview.module.css";

type QuoteState = { status: "loading" | "unavailable" | "ready"; snapshot: QuoteSnapshot | null };
const utcDate = new Intl.DateTimeFormat("en-US", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "UTC", hour12: false });

export function OverviewMarket({ symbols }: { symbols: string[] }) {
  const batch = [...new Set(symbols)].slice(0, 30);
  const symbolQuery = batch.join(",");
  const [version, setVersion] = useState(0);
  const [state, setState] = useState<QuoteState>({ status: "loading", snapshot: null });

  useEffect(() => {
    if (!symbolQuery) return;
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch("/api/market/quotes?symbols=" + encodeURIComponent(symbolQuery), { cache: "no-store", signal: controller.signal });
        const snapshot = response.ok ? readQuoteSnapshot(await response.json(), symbolQuery.split(",")) : null;
        if (!controller.signal.aborted) setState(snapshot ? { status: "ready", snapshot } : { status: "unavailable", snapshot: null });
      } catch {
        if (!controller.signal.aborted) setState({ status: "unavailable", snapshot: null });
      }
    }
    void load();
    return () => controller.abort();
  }, [symbolQuery, version]);

  const loading = state.status === "loading" && batch.length > 0;
  const snapshot = state.snapshot;
  const quotes = snapshot?.quotes ?? [];
  const statusText = loading ? "Checking source" : quotes.length ? "Quotes returned" : "Unavailable";
  const statusTone = loading ? "pending" : quotes.length ? "ready" : "unavailable";
  const missing = batch.length - quotes.length;
  const coveragePct = batch.length ? quotes.length / batch.length * 100 : 0;

  return (
    <section aria-labelledby="market" className={styles.marketCard}>
      <div className={styles.marketHeading}>
        <div>
          <p className={styles.marketEyebrow}>Market data / USD</p>
          <h2 id="market" className={styles.marketTitle}>Market snapshot</h2>
        </div>
        <button className={styles.refresh} type="button" onClick={() => { setState({ status: "loading", snapshot: null }); setVersion(value => value + 1); }} disabled={loading || !batch.length} aria-label="Refresh latest IEX quotes" title="Refresh latest IEX quotes"><OverviewIcon name="refresh" size={18} /></button>
      </div>
      <div className={styles.marketTop}>
        <div>
          <p className={styles.marketCaption}>Latest quote coverage</p>
          <p className={styles.marketNumber}>{loading ? "…" : quotes.length}<span> / {batch.length}</span></p>
        </div>
        <p aria-live="polite" className={styles.marketStatus} data-tone={statusTone}><span className={styles.statusDot} />{statusText}</p>
      </div>
      <div className={styles.marketTrack} role="img" aria-label={loading ? "Quote coverage is being checked" : quotes.length + " of " + batch.length + " research profiles have a valid returned quote"}>
        {batch.map((symbol, index) => <span key={symbol} className={index < quotes.length ? styles.marketTrackFilled : ""} />)}
      </div>
      <p className={styles.marketLegend}>{loading ? "Checking Alpaca IEX" : quotes.length + " returned · " + missing + " unavailable"} {quotes.length > 0 && <span> · {Math.round(coveragePct)}% of requested profiles</span>}</p>
      <div className={styles.snapshotBody}>
        {quotes.length > 0 ? (
          <ul className={styles.quoteList} aria-label="Latest eligible IEX trades">
            {quotes.slice(0, 3).map(quote => (
              <li key={quote.symbol} className={styles.quoteRow}>
                <Link href={"/stocks/" + quote.symbol} className={styles.quoteSymbol}><CompanyLogo symbol={quote.symbol} size={23}/> {quote.symbol}</Link>
                <span className={styles.quotePrice}>{usd(quote.price)}</span>
                <time dateTime={quote.asOf}>{utcDate.format(new Date(quote.asOf))} UTC</time>
              </li>
            ))}
          </ul>
        ) : (
          <div className={styles.marketEmpty}>
            <span className={styles.marketEmptyIcon}><OverviewIcon name="pulse" size={24} /></span>
            <div>
              <p className={styles.emptyTitle}>{loading ? "Checking latest trades" : "No quote observations"}</p>
              <p className={styles.emptyText}>{loading ? "Waiting for the configured source." : state.status === "ready" ? "IEX returned no valid trades for these symbols." : batch.length === 0 ? "No research symbols are available." : "An available Alpaca IEX feed is required. Prices are unavailable."}</p>
            </div>
          </div>
        )}
      </div>
      <div className={styles.marketFooter}>
        <p>{snapshot ? <>Retrieved <time dateTime={snapshot.retrievedAt}>{utcDate.format(new Date(snapshot.retrievedAt))} UTC</time>. </> : null}IEX only, not consolidated. Historical returns unavailable.</p>
        <Link href="/screener">All quotes <OverviewIcon name="arrow" size={15} /></Link>
      </div>
    </section>
  );
}
