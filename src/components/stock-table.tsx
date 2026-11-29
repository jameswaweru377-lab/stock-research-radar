import Link from "next/link";
import { CompanyLogo } from "./company-logo";
import { WatchlistButton } from "./watchlist-button";
import { SourceBadge } from "./source-badge";
import { percent, usd } from "@/lib/data/format";
import type { StockSummary } from "@/lib/data/types";

export function StockTable({ stocks, empty }: { stocks: StockSummary[]; empty: string }) {
  if (!stocks.length) return <p className="panel p-6" role="status">{empty}</p>;
  return (
    <div className="panel overflow-x-auto" role="region" aria-label="Research companies table" tabIndex={0}>
      <table className="data-table">
        <thead><tr>
          {["Company", "Sector / industry", "Price (USD)", "1y return", "Watchlist"].map(title => <th scope="col" key={title}>{title}</th>)}
        </tr></thead>
        <tbody>
          {stocks.map(stock => (
            <tr key={stock.symbol}>
              <td><CompanyLogo symbol={stock.symbol} size={26}/> <Link className="font-bold underline" href={`/stocks/${stock.symbol}`}>{stock.symbol}</Link><span className="muted block text-sm">{stock.name}</span></td>
              <td>{stock.sector}<span className="muted block text-sm">{stock.industry}</span></td>
              <td>{stock.price.data === null ? <SourceBadge {...stock.price} /> : <>{usd(stock.price.data)} <SourceBadge {...stock.price} />{stock.price.asOf && <span className="muted block text-xs">Trade: {new Date(stock.price.asOf).toLocaleString("en-US", { timeZone: "UTC", dateStyle: "short", timeStyle: "short" })} UTC</span>}</>}</td>
              <td>{stock.return1y.data === null ? <SourceBadge {...stock.return1y} /> : <>{percent(stock.return1y.data)} <SourceBadge {...stock.return1y} />{stock.return1y.asOf && <span className="muted block text-xs">US session: {stock.return1y.asOf}</span>}</>}</td>
              <td><WatchlistButton symbol={stock.symbol} compact /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
