import { notFound } from "next/navigation";
import { SymbolOverview } from "@/components/symbol-overview";
export default async function StockPage({params}:{params:Promise<{symbol:string}>}){
 const symbol=(await params).symbol.toUpperCase();
 if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol))notFound();
 return <SymbolOverview symbol={symbol}/>;
}
