"use client";
import Link from "next/link";
import { CompanyLogo } from "@/components/company-logo";
import { useStockPerformance } from "@/components/stock-performance";
import { StockPriceChart } from "@/components/stock-price-chart";
export function DirectStockChart({symbol}:{symbol:string}){
 const reading=useStockPerformance(symbol);
 return <main className="space-y-3">
  <header className="panel p-4 flex items-center justify-between gap-3">
   <div className="flex items-center gap-3"><CompanyLogo symbol={symbol} size={42}/><div><h1 className="text-2xl font-semibold">{symbol}</h1><p className="muted text-xs">US equity · USD</p></div></div>
   <Link className="control" href="/market-discovery">Back to Markets</Link>
  </header>
  <StockPriceChart symbol={symbol} reading={reading}/>
 </main>;
}
