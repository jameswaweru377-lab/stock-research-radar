"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { BrandMark, SiteHeader } from "./site-header";
import { CurrencySelector } from "./currency";
import { WorkspaceFrame } from "./workspace-frame";

const items = [
  { href: "/", label: "Overview", icon: "overview" },
  { href: "/ranked", label: "Ranked", icon: "ranked" },
  { href: "/market-analysis", label: "Markets", icon: "markets" },
  { href: "/market-movers", label: "Movers", icon: "movers" },
  { href: "/chart/NVDA", label: "Charts", icon: "markets" },
  { href: "/watchlist", label: "Watchlist", icon: "watchlist" },
] as const;

function SideIcon({name}:{name:string}) {
  const common={fill:"none",stroke:"currentColor",strokeWidth:1.8,strokeLinecap:"round" as const,strokeLinejoin:"round" as const};
  return <svg viewBox="0 0 24 24" aria-hidden="true" {...common}>
    {name==="overview"&&<><rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="8" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/><rect x="13" y="13" width="8" height="8" rx="1.5"/></>}
    {name==="markets"&&<><path d="M3 20h18M5 16l4-5 4 3 6-8"/><path d="M15 6h4v4"/></>}
    {name==="momentum"&&<><path d="M3 17h4l3-9 4 12 3-7h4"/><path d="M17 5h4v4"/></>}
    {name==="movers"&&<path d="m13 2-9 12h7l-1 8 10-13h-7l1-7Z"/>}
    {name==="ranked"&&<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></>}
    {name==="watchlist"&&<path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1-5.4-2.9-5.4 2.9 1-6.1-4.4-4.3 6.1-.9L12 3Z"/>}
    {name==="settings"&&<><circle cx="12" cy="12" r="3"/><path d="m19 13 2 1-2 4-2-1-2 1v2h-5v-2l-2-1-2 1-2-4 2-1v-2l-2-1 2-4 2 1 2-1V4h5v2l2 1 2-1 2 4-2 1v2Z"/></>}
  </svg>;
}
function current(path:string,href:string) {
  if (href==="/chart/NVDA") return path.startsWith("/chart/") ;
  return href==="/" ? path==="/" : path===href || path.startsWith(href+"/");
}

export function SiteShell({children,privatePortfolio=false}:{children:React.ReactNode;privatePortfolio?:boolean}) {
  const path=usePathname();
  if(path==="/login") return <>{children}</>;
  const fullChart=/^\/chart\/[^/]+$/.test(path);
  if(fullChart) {return <div className="radar-shell" data-market-ui data-chart-shell="true" data-chart-reference>
    <aside className="chart-reference-nav" aria-label="Chart workspace navigation"><Link href="/" className="chart-reference-brand" aria-label="Stock Research Radar"><BrandMark size={36}/></Link><nav aria-label="Workspace destinations">{[items[0],items[2],items[3],items[4],{href:"/momentum-radar",label:"Momentum",icon:"momentum"} as const,items[5],items[1]].map(item=><Link key={item.href} href={item.href} aria-current={current(path,item.href)?"page":undefined} title={item.label} prefetch={false}><SideIcon name={item.icon}/><span>{item.label}</span></Link>)}</nav><Link href="/account" className="chart-reference-settings" aria-label="Workspace settings" title="Settings"><SideIcon name="settings"/></Link></aside>
    <div className="sage-content">
      <main id="content" tabIndex={-1} className="radar-full-chart">{children}</main>
    </div>
  </div>;}
  const marketUi = path === "/market-analysis" || path.startsWith("/stocks/");
  // The data attributes let older page styles keep working while design.css sets the look.
  return <div className="d-shell radar-shell" data-ranked-ref={path==="/ranked"||undefined} data-markets-ref={path==="/market-analysis"||undefined} data-market-ui={marketUi||undefined} data-terminal-page={path==="/market-movers"?"Movers":undefined} data-mover-look={/^\/stocks\/[^/]+$/.test(path)||undefined}>
    <a className="radar-skip-link" href="#content">Skip to content</a>
    <SiteHeader privatePortfolio={privatePortfolio}/>
    <main id="content" tabIndex={-1} className="d-wrap d-main radar-main"><WorkspaceFrame>{children}</WorkspaceFrame></main>
    <footer className="d-wrap d-foot"><span>Research only. Nothing here places a real order.</span><span className="d-foot-currency"><CurrencySelector segmented/></span><a href="https://www.exchangerate-api.com" rel="noreferrer">Rates By Exchange Rate API</a><Link href="/data-coverage">Where the data comes from</Link></footer>
  </div>;
}
