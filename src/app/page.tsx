import Link from "next/link";
import { getStockProvider } from "@/lib/data/provider";
import { SourceBadge } from "@/components/source-badge";
import { WatchlistSummary } from "@/components/watchlist-summary";
import { OverviewIcon } from "@/components/overview-icon";
import { OverviewMarket } from "@/components/overview-market";
import { summarizeSectors } from "@/components/overview-data";
import styles from "@/components/overview.module.css";

const sectorColors = ["#387460", "#dfb953", "#bd6149", "#888e82", "#8e729e", "#5a86aa"];

export default async function Home() {
  const provider = getStockProvider();
  const result = await provider.listStocks();
  const stocks = result.data ?? [];
  const distribution = summarizeSectors(stocks);
  const symbols = stocks.map(stock => stock.symbol);
  const featured = await Promise.all(stocks.slice(0, 4).map(stock => provider.getStock(stock.symbol)));
  const sectorGradient = distribution.map(({ share }, index) => {
    const start = distribution.slice(0, index).reduce((total, item) => total + item.share, 0);
    return sectorColors[index % sectorColors.length] + " " + start + "% " + (start + share) + "%";
  }).join(", ");

  return (
    <div className={styles.overview}>
      <header className={styles.heading}>
        <div>
          <p className={styles.kicker}>Your research desk <span aria-hidden="true" /> US equities</p>
          <h1>Market overview</h1>
          <p className={styles.subtitle}>Keep your research focused. Follow the companies, facts and sources that matter.</p>
        </div>
        <div className={styles.headingActions}>
          <div className={styles.mode}><SourceBadge status={result.status} source={result.source} /> <span>Research universe</span></div>
          <Link className="action" href="/screener">Explore screener <OverviewIcon name="arrow" size={18} /></Link>
        </div>
      </header>

      <div className={styles.sourceLine}>
        <span><span className={styles.sourceDot} aria-hidden="true" /> {result.source}</span>
        <span>USD prices · Research only</span>
      </div>

      <section aria-label="Research summary" className={styles.stats}>
        <Link href="/screener" className={styles.statCard + " " + styles.statLink}>
          <span className={styles.statIcon + " " + styles.forest}><OverviewIcon name="grid" /></span>
          <div className={styles.statInfo}>
            <p className={styles.statLabel}>Research universe</p>
            <p className={styles.statValue}>{stocks.length}<span className={styles.statUnit}> companies</span></p>
            <p className={styles.caption}>{result.status === "demo" ? "Bundled demo profiles" : "Sample shown here · search to explore the full SEC company list"}</p>
          </div>
          <span className={styles.statArrow}><OverviewIcon name="arrow" size={16} /></span>
        </Link>
        <WatchlistSummary coveredSymbols={symbols} />
        <div className={styles.statCard}>
          <span className={styles.statIcon + " " + styles.terra}><OverviewIcon name="layers" /></span>
          <div className={styles.statInfo}>
            <p className={styles.statLabel}>Sector breadth</p>
            <p className={styles.statValue}>{distribution.length}<span className={styles.statUnit}> sectors</span></p>
            <p className={styles.caption}>Current profile distribution</p>
          </div>
        </div>
      </section>

      <div className={styles.mainGrid}>
        <OverviewMarket key={symbols.join(",")} symbols={symbols} />
        <section aria-labelledby="sector-heading" className={styles.sectorCard}>
          <div className={styles.panelHeader}>
            <div>
              <p className={styles.sectionKicker}>Research universe</p>
              <h2 id="sector-heading">Sector mix</h2>
            </div>
            <SourceBadge status={result.status} source={result.source} />
          </div>
          {distribution.length ? (
            <div className={styles.sectorContent}>
              <div className={styles.donut} style={{ background: "conic-gradient(" + sectorGradient + ")" }} aria-hidden="true">
                <div className={styles.donutInner}><strong>{stocks.length}</strong><span>profiles</span></div>
              </div>
              <ul className={styles.sectorLegend}>
                {distribution.map(({ sector, count, share }, index) => (
                  <li key={sector}>
                    <span className={styles.sectorSwatch} style={{ backgroundColor: sectorColors[index % sectorColors.length] }} aria-hidden="true" />
                    <span className={styles.sectorName}>{sector}</span>
                    <span className={styles.sectorQuantity}><strong>{count}</strong><small>{share.toFixed(1)}%</small></span>
                  </li>
                ))}
              </ul>
            </div>
          ) : <p className={styles.emptySector}>No company profiles available.</p>}
          <p className={styles.sectorNote}>Share of the companies shown above, not US market weights. Sector data is not yet available for SEC-sourced companies.</p>
          <Link href="/screener" className={styles.textLink}>Browse all companies <OverviewIcon name="arrow" size={16} /></Link>
        </section>
      </div>

      <section aria-labelledby="featured" className={styles.queueSection}>
        <div className={styles.sectionHeading}>
          <div>
            <p className={styles.sectionKicker}>Featured research</p>
            <h2 id="featured">In the queue</h2>
            <p className={styles.caption}>Selected profiles, not ranked investment recommendations.</p>
          </div>
          <Link href="/screener" className="control">View all <OverviewIcon name="arrow" size={16} /></Link>
        </div>
        {featured.some(item => item.data !== null) ? (
          <div className={styles.researchGrid}>
            {featured.map((item, index) => {
              const stock = item.data;
              if (!stock) return null;
              return (
                <article key={stock.symbol} className={styles.researchCard} data-tone={["dark", "fern", "gold", "terra"][index % 4]}>
                  <Link href={"/stocks/" + stock.symbol} className={styles.researchLink}>
                    <div className={styles.researchCardTop}>
                      <span className={styles.ticker}>{stock.symbol}</span>
                      <span className={styles.researchArrow}><OverviewIcon name="arrow" size={18} /></span>
                    </div>
                    <div className={styles.researchBody}>
                      <p className={styles.researchSector}>{stock.industry}</p>
                      <h3>{stock.name}</h3>
                      <p className={styles.researchQuestion}>{stock.question}</p>
                    </div>
                    <p className={styles.researchFooter}>Open research profile <span>{item.status === "demo" ? "Demo" : item.source}</span></p>
                  </Link>
                </article>
              );
            })}
          </div>
        ) : <p className={styles.emptySector}>Company profiles are unavailable.</p>}
      </section>

      <section className="panel p-5 space-y-4" aria-labelledby="research-desk-tools"><div><p className="eyebrow">Research workflow</p><h2 id="research-desk-tools" className="text-xl font-semibold">Your research tools</h2><p className="muted text-sm">Explore data evidence, evaluate historical strategies and review risk before making decisions.</p></div><div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{[["Market data", "Corporate actions and sources", "/market-data"],["Market analysis", "Historical regimes and relative rankings", "/market-analysis"],["Nightly review", "Import dated session reviews", "/nightly"],["Paper portfolio", "Virtual funds and risk checks", "/portfolio"],["Notifications", "Local research and risk notices", "/notifications"],["Account & sync", "Optional private watchlist and notes", "/account"]].map(([label,detail,href]) => <Link key={href} href={href} className="rounded-xl border border-[var(--line)] p-4 hover:bg-[var(--surface)]"><p className="font-semibold">{label} <span aria-hidden="true">↗</span></p><p className="muted text-sm mt-1">{detail}</p></Link>)}</div></section>
      <section aria-labelledby="board" className={styles.board}>
        <div className={styles.panelHeader}>
          <div>
            <p className={styles.sectionKicker}>Explore further</p>
            <h2 id="board">Research board</h2>
          </div>
          <Link className={styles.textLink} href="/data-coverage">Data coverage <OverviewIcon name="arrow" size={16} /></Link>
        </div>
        <div className={styles.boardLinks}>
          <Link className={styles.boardLink} href="/screener">
            <span className={styles.statIcon + " " + styles.forest}><OverviewIcon name="search" size={18} /></span>
            <span><strong>Find a company</strong><small>Search profiles, filter and compare</small></span>
            <OverviewIcon name="arrow" size={16} />
          </Link>
          <Link className={styles.boardLink} href={stocks.length ? "/stocks/" + stocks[0].symbol + "#financials" : "/data-coverage"}>
            <span className={styles.statIcon + " " + styles.terra}><OverviewIcon name="file" size={18} /></span>
            <span><strong>SEC fundamentals</strong><small>Reported facts when SEC access is configured</small></span>
            <OverviewIcon name="arrow" size={16} />
          </Link>
          <Link className={styles.boardLink} href="/watchlist">
            <span className={styles.statIcon + " " + styles.gold}><OverviewIcon name="star" size={18} /></span>
            <span><strong>Manage watchlist</strong><small>Keep research names saved in this browser</small></span>
            <OverviewIcon name="arrow" size={16} />
          </Link>
        </div>
      </section>
    </div>
  );
}
