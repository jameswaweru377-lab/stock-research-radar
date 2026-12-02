"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { SiteHeader } from "./site-header";
import { WorkspaceFrame } from "./workspace-frame";
export function SiteShell({children}:{children:React.ReactNode}){
  const path=usePathname();
  if(path==="/login")return <>{children}</>;
  return <div className={path==="/"?"sage-shell":"radar-shell"}>{path==="/"&&<aside className="sage-sidebar"><Link href="/" className="sage-brand"><svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="2" y="15" width="5" height="7" rx="1"/><rect x="9" y="9" width="5" height="13" rx="1"/><rect x="16" y="2" width="5" height="20" rx="1"/></svg><span>James’s<br/>Stock Research Radar</span></Link><nav aria-label="Overview navigation">{[["/","Overview","⌂"],["/market-analysis","Markets","↗"],["/market-movers","Market Movers","⇅"],["/momentum-radar","Momentum Radar","◎"],["/screener","Research","▤"],["/watchlist","Watchlist","☆"],["/account","Settings","⚙"]].map(([href,label,icon])=><Link key={href} href={href} aria-current={path===href?"page":undefined}><span aria-hidden="true">{icon}</span>{label}</Link>)}</nav></aside>}<div className="sage-content"><a className="radar-skip-link" href="#content">Skip to content</a><SiteHeader/><main id="content" tabIndex={-1} className="wrap radar-main"><WorkspaceFrame>{children}</WorkspaceFrame></main><footer className="wrap radar-footer"><div><p className="radar-footer-brand">Stock Research Radar</p></div><Link href="/data-coverage" className="radar-footer-link">Sources &amp; coverage <span aria-hidden="true">↗</span></Link></footer></div></div>;
}
