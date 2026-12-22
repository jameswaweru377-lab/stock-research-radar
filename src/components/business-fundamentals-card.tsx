import type { SecFinancialFact } from "../lib/sec/types";
import { businessFundamentals } from "../lib/sec/business-fundamentals";
import styles from "./business-fundamentals-card.module.css";

const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", notation: "compact", maximumFractionDigits: 2 });
const percent = new Intl.NumberFormat("en-US", { maximumFractionDigits: 1, signDisplay: "exceptZero" });
const dateFormat = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dateLabel = (date: string) => dateFormat.format(new Date(date));
const amount = (n: number | null) => n === null ? "Not available" : dollars.format(n);
const pct = (n: number) => percent.format(n) + "%";

function Evidence({ end, filed, sources, balance = false, basis }: {
 end: string | null; filed: string | null; sources: string[]; balance?: boolean; basis?: "annual" | "four-quarters";
}) {
 if (!end || !sources.length) return null;
 return <footer className={styles.evidence}>
  <span>{balance ? "Balance at " : basis === "four-quarters" ? "4 quarters to " : "Year ended "}<time dateTime={end}>{dateLabel(end)}</time></span>
  {filed && <span>Filed through <time dateTime={filed}>{dateLabel(filed)}</time></span>}
  <span>{sources.map((url, i) => <a key={url} href={url} target="_blank" rel="noreferrer"
   aria-label={sources.length === 1 ? "SEC filing (opens in a new tab)" : "SEC filing " + (i + 1) + " (opens in a new tab)"}>
   {sources.length === 1 ? "SEC filing" : "Filing " + (i + 1)}
  </a>)}</span>
 </footer>;
}

export function BusinessFundamentalsCard({ history, retrievedAt }: {
 history: Record<string, SecFinancialFact[]> | null; retrievedAt: string | null;
}) {
 const { revenue, cash, debt } = businessFundamentals(history ?? {}, retrievedAt ?? "");
 const hasNumbers = revenue.amount !== null || cash.operating !== null || debt.amount !== null || debt.cash !== null;
 return <section className={styles.card} aria-labelledby="business-fundamentals-title">
  <header className={styles.header}>
   <h2 id="business-fundamentals-title">Business fundamentals</h2>
   <p>{hasNumbers ? "Latest comparable SEC figures. Amounts in USD." : "Comparable SEC figures in USD are not available for this company."}</p>
  </header>
  <div className={styles.grid}>
   <section className={styles.tile} aria-label="Revenue">
    <h3>Revenue</h3>
    <strong>{amount(revenue.amount)}</strong>
    <p>{revenue.growth !== null && revenue.comparisonEnd
     ? <>{pct(revenue.growth)} vs. {revenue.basis === "four-quarters" ? "the 4 quarters to" : "year ended"} <time dateTime={revenue.comparisonEnd}>{dateLabel(revenue.comparisonEnd)}</time></>
     : revenue.amount !== null ? "No comparable prior year." : "No comparable annual revenue."}</p>
    <Evidence {...revenue}/>
   </section>
   <section className={styles.tile} aria-label="Cash generation">
    <h3>Cash generation</h3>
    <strong>{amount(cash.free ?? cash.operating)}</strong>
    <p>{cash.free !== null
     ? "Free cash flow after reported property and equipment spending."
     : cash.operating !== null ? "Operating cash flow only. Free cash flow is unavailable." : "No comparable operating cash flow."}</p>
    <Evidence {...cash}/>
   </section>
   <section className={styles.tile} aria-label="Debt and cash">
    <h3>Debt and cash</h3>
    <strong>{amount(debt.amount)}</strong>
    <p>{debt.amount !== null ? debt.label + "." : "No complete debt figure for this balance date."}
     {debt.cash !== null && <> Cash and equivalents: <b>{amount(debt.cash)}</b>.</>}</p>
    <Evidence {...debt} balance/>
   </section>
  </div>
  <details className={styles.calculations}><summary>How these figures are calculated</summary>
   <ul>
    <li>Revenue: the latest four quarters when they are newer than the latest annual report, otherwise the latest fiscal year. A fourth quarter is the full year less its first three quarters.</li>
    <li>Revenue growth: (revenue ÷ revenue for the same span a year earlier − 1) × 100. Requires comparable periods and a positive earlier value.</li>
    <li>Free cash flow: annual operating cash flow minus reported property and equipment purchases for the same period.</li>
    <li>Debt: take the reported debt and lease figure when available. Otherwise, show matched current and noncurrent long-term debt from the same filing, explicitly labeled long-term. Cash is shown separately, not netted.</li>
   </ul>
   <p>Missing does not mean zero. These reported figures are not forecasts.</p>
  </details>
 </section>;
}
