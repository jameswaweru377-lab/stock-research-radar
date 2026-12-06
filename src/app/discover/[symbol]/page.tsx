import { notFound, redirect } from "next/navigation";
export default async function DiscoveryDetailPage({params}:{params:Promise<{symbol:string}>}){
 const symbol=(await params).symbol.toUpperCase();
 if(!/^[A-Z][A-Z0-9.-]{0,14}$/.test(symbol))notFound();
 redirect("/stocks/"+encodeURIComponent(symbol));
}
