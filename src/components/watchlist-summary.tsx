"use client";

import Link from "next/link";
import { useWatchlist } from "@/lib/use-watchlist";
import { OverviewIcon } from "./overview-icon";
import styles from "./overview.module.css";

export function WatchlistSummary({ coveredSymbols }: { coveredSymbols: string[] }) {
  const tracked = useWatchlist();
  const count = coveredSymbols.filter(symbol => tracked.includes(symbol)).length;
  return (
    <Link href="/watchlist" className={styles.statCard + " " + styles.statLink}>
      <span className={styles.statIcon + " " + styles.gold}><OverviewIcon name="star" /></span>
      <div className={styles.statInfo}>
        <p className={styles.statLabel}>Research watchlist</p>
        <p className={styles.statValue}>{count}<span className={styles.statUnit}> saved</span></p>
        <p className={styles.caption}>Covered names · browser storage</p>
      </div>
      <span className={styles.statArrow}><OverviewIcon name="arrow" size={16} /></span>
    </Link>
  );
}
