import { notFound } from "next/navigation";
import { DirectStockChart } from "@/components/direct-stock-chart";
export const dynamic="force-dynamic";
export default async function ChartPage({params}:{params:Promise<{symbol:string}>}){
 const symbol=(await params).symbol.toUpperCase();
 if(!/^[A-Z][A-Z0-9.-]{0,9}$/.test(symbol))notFound();
 return <DirectStockChart symbol={symbol}/>;
}
