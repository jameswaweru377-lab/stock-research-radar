
import { notFound } from "next/navigation";
import { ChartWorkspace } from "@/components/chart-workspace";
export default async function ChartPage({params}:{params:Promise<{symbol:string}>}){
 const symbol=(await params).symbol.toUpperCase();
 if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol))notFound();
 return <ChartWorkspace symbol={symbol}/>;
}
