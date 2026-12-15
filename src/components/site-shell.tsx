"use client";
import { useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import Link from "next/link";
import {OverviewSidebarStatus} from "./overview-reference";
import {CurrencySelector} from "./currency";
import { SiteHeader } from "./site-header";
import { WorkspaceFrame } from "./workspace-frame";
import { RankedIcon, RankedMarketCard, RankedSidebarExtras, rankedNavIcons } from "./ranked-sidebar";

const tools = { href: "/tools", label: "Tools", icon: "more" } as const;
const ranked = { href: "/ranked", label: "Ranked", icon: "ranked" } as const;
const items = [
  { href: "/", label: "Overview", icon: "overview" },
  ranked,
  { href: "/market-analysis", label: "Markets", icon: "markets" },
  { href: "/market-movers", label: "Movers", icon: "movers" },
  { href: "/chart/NVDA", label: "Charts", icon: "markets" },
  { href: "/watchlist", label: "Watchlist", icon: "watchlist" },
  tools,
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
    {name==="sync"&&<><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.6 8a7.5 7.5 0 0 1 13-2L20 8M4 16l1.4 2a7.5 7.5 0 0 0 13-2"/></>}
    {name==="reports"&&<><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6M9 12h6M9 16h4"/></>}
    {name==="tools"&&<><rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 8h8M8 12h3m3 0h2M8 16h3m3 0h2"/></>}
    {name==="account"&&<><circle cx="12" cy="8" r="3"/><path d="M5 20v-2a6 6 0 0 1 6-6h2a6 6 0 0 1 6 6v2"/></>}
    {name==="more"&&<><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>}
    {name==="settings"&&<><circle cx="12" cy="12" r="3"/><path d="m19 13 2 1-2 4-2-1-2 1v2h-5v-2l-2-1-2 1-2-4 2-1v-2l-2-1 2-4 2 1 2-1V4h5v2l2 1 2-1 2 4-2 1v2Z"/></>}
  </svg>;
}
function current(path:string,href:string) {
  if (href==="/chart/NVDA") return path.startsWith("/chart/") ;
  return href==="/" ? path==="/" : path===href || path.startsWith(href+"/") || (href==="/market-analysis" && (path==="/crypto-markets" || path.startsWith("/stocks/") || path.startsWith("/crypto/")));
}
function PrimaryLink({item,path,onClick}:{item:typeof items[number];path:string;onClick?:React.MouseEventHandler<HTMLAnchorElement>}) {
 return <Link href={item.href} aria-label={item.label} aria-current={current(path,item.href)?"page":undefined} onClick={onClick}>
   <SideIcon name={item.icon}/><span className="terminal-nav-label">{item.label}</span>
 </Link>;
}
const sidebarKey = "radar.sidebar.collapsed";
const sidebarEvent = "radar:sidebar";
function subscribeSidebar(notify: () => void) {
  window.addEventListener(sidebarEvent, notify);
  window.addEventListener("storage", notify);
  return () => {
    window.removeEventListener(sidebarEvent, notify);
    window.removeEventListener("storage", notify);
  };
}
let sidebarOverride: boolean | undefined;
function readSidebar() {
  try { return localStorage.getItem(sidebarKey) === "true"; }
  catch { return sidebarOverride ?? false; }
}

export function SiteShell({children}:{children:React.ReactNode}) {
  const path=usePathname();
  const collapsed = useSyncExternalStore(subscribeSidebar, readSidebar, () => false);
  const toggleSidebar = () => {
    sidebarOverride = !collapsed;
    try { localStorage.setItem(sidebarKey, String(sidebarOverride)); } catch {}
    window.dispatchEvent(new Event(sidebarEvent));
  };
  if(path==="/login") return <>{children}</>;
  const fullChart=/^\/chart\/(?:crypto\/)?[^/]+$/.test(path);
  if(fullChart) {const stockChart=!path.startsWith("/chart/crypto/");return <div className="radar-shell" data-market-ui data-chart-shell="true" data-chart-reference={stockChart||undefined}>
    {stockChart&&<aside className="chart-reference-nav" aria-label="Chart workspace navigation"><Link href="/" className="chart-reference-brand" aria-label="Stock Research Radar"><svg viewBox="0 0 28 28" fill="currentColor" aria-hidden="true"><rect x="2" y="15" width="5" height="11" rx="1"/><rect x="11" y="8" width="5" height="18" rx="1"/><rect x="20" y="2" width="5" height="24" rx="1"/></svg></Link><nav aria-label="Workspace destinations">{[items[0],items[2],items[3],items[4],{href:"/momentum-radar",label:"Momentum",icon:"momentum"} as const,items[5],items[1]].map(item=><Link key={item.href} href={item.href} aria-current={current(path,item.href)?"page":undefined} title={item.label} prefetch={false}><SideIcon name={item.icon}/><span>{item.label}</span></Link>)}</nav><Link href="/account" className="chart-reference-settings" aria-label="Workspace settings" title="Settings"><SideIcon name="settings"/></Link></aside>}
    <div className="sage-content">
      <main id="content" tabIndex={-1} className="radar-full-chart">{children}</main>
    </div>
  </div>;}
  const extraTitles:Record<string,string>={"/account":"Settings","/notifications":"Notifications","/notifications/settings":"Notification settings","/calendar":"Calendar","/watchlist":"Watchlist"};
  // Every page shows its name in the same place: the top bar.
  const title = path==="/market-analysis" || path==="/crypto-markets" ? "Markets" : extraTitles[path] ?? items.find(item => current(path,item.href))?.label;
  const marketUi = ["/market-analysis", "/crypto-markets"].includes(path) || /^\/(chart|stocks|crypto)\//.test(path);
  const overviewRef=path==="/";
  const rankedRef = path==="/ranked";
  const marketsRef = path==="/market-analysis";
  const referencePage = ["/", "/ranked", "/market-analysis", "/market-movers", "/watchlist"].includes(path);
  const intro = path==="/watchlist" ? ["Watchlist","Your saved companies and research evidence."] : null;
  return <div className="radar-shell" data-reference-dashboard={referencePage || undefined} data-ranked-ref={rankedRef || undefined} data-overview-ref={overviewRef||undefined} data-markets-ref={marketsRef||undefined} data-market-ui={marketUi || undefined} data-terminal-page={title} data-sidebar-collapsed={collapsed}>
    <aside id="terminal-sidebar" className="terminal-sidebar" aria-label="Main navigation" onDoubleClick={event => {
      if (collapsed && window.matchMedia("(min-width: 1101px)").matches &&
          event.target instanceof Element && !event.target.closest("a,button")) toggleSidebar();
    }}>
      <Link href="/" className="terminal-brand">
        <span className="terminal-brand-mark">{marketsRef?<svg viewBox="0 0 28 28" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="14" cy="14" r="12"/><circle cx="14" cy="14" r="8"/><circle cx="14" cy="14" r="4"/><path d="m14 14 8-8"/></svg>:<svg viewBox="0 0 28 28" fill="currentColor" aria-hidden="true"><rect x="1" y="16" width="4" height="11" rx="1"/><rect x="8" y="9" width="4" height="18" rx="1"/><rect x="15" y="2" width="4" height="25" rx="1"/><rect x="22" y="12" width="4" height="15" rx="1"/></svg>}</span>
        <span className="terminal-brand-name">{(path==="/market-movers"||marketsRef)?<>Stock Research<br/><b>Radar</b></>:<>Stock Research Radar<small>Private · Research · Markets</small></>}</span>
      </Link>
      <button type="button" className="terminal-sidebar-toggle" aria-controls="terminal-sidebar" aria-expanded={!collapsed}
        aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"} title={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={toggleSidebar}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 5v14m4-14v14"/><path d={collapsed ? "M12 12h8m-3-3 3 3-3 3" : "M20 12h-8m3-3-3 3 3 3"}/>
        </svg>
      </button>
      <nav className="terminal-nav terminal-nav-desktop" aria-label="Desktop primary">
        {rankedRef || marketsRef || overviewRef
          ? items.filter(item=>!["Charts","Tools"].includes(item.label)).map(item=><Link key={item.href} href={item.href} aria-label={item.label} aria-current={current(path,item.href)?"page":undefined}>{(marketsRef||overviewRef)&&item.icon==="ranked"?<SideIcon name="ranked"/>:<RankedIcon name={rankedNavIcons[item.icon]??"home"}/>}<span className="terminal-nav-label">{item.label}</span></Link>)
          : items.filter(item=>path!=="/market-movers"||!["Charts","Tools"].includes(item.label)).map(item=><PrimaryLink key={item.href} item={item} path={path}/>)}
        {rankedRef&&!collapsed&&<RankedSidebarExtras/>}
        {marketsRef&&<><div className="markets-sidebar-divider"/><Link href="/account" aria-label="Account Sync"><SideIcon name="sync"/><span className="terminal-nav-label">Account Sync</span></Link><div className="markets-sidebar-divider"/><Link href="/portfolio" aria-label="Portfolio"><SideIcon name="tools"/><span className="terminal-nav-label">Portfolio</span></Link><Link href="/reports" aria-label="Reports"><SideIcon name="reports"/><span className="terminal-nav-label">Reports</span></Link><Link href="/tools" aria-label="Research tools"><SideIcon name="tools"/><span className="terminal-nav-label">Research Tools</span></Link><Link href="/chart/NVDA" aria-label="Charts"><SideIcon name="markets"/><span className="terminal-nav-label">Charts</span></Link><Link href="/notifications" aria-label="Alerts"><RankedIcon name="cloud"/><span className="terminal-nav-label">Alerts</span></Link><div className="markets-sidebar-divider"/><Link href="/account" aria-label="Settings"><SideIcon name="settings"/><span className="terminal-nav-label">Settings</span></Link><Link href="/data-coverage" aria-label="Sources and coverage"><RankedIcon name="db"/><span className="terminal-nav-label">Sources &amp; coverage</span></Link></>}
        {path==="/market-movers"&&<><Link href="/account" aria-label="Account Sync"><SideIcon name="sync"/><span className="terminal-nav-label">Account Sync</span></Link><div className="mover-sidebar-divider"/><Link href="/reports" aria-label="Reports"><SideIcon name="reports"/><span className="terminal-nav-label">Reports</span></Link><Link href="/tools" aria-label="Research Tools"><SideIcon name="tools"/><span className="terminal-nav-label">Research Tools</span></Link><Link href="/account" aria-label="Settings"><SideIcon name="settings"/><span className="terminal-nav-label">Settings</span></Link></>}
      </nav>
      <nav className="terminal-nav terminal-nav-mobile" aria-label="Mobile primary">
        {items.filter(item=>item!==tools&&item!==ranked).map(item=><PrimaryLink key={item.href} item={item} path={path}/>)}
        <details className="terminal-mobile-more" onKeyDown={event=>{
          if(event.key==="Escape"&&event.currentTarget.open){
            event.currentTarget.open=false;
            event.currentTarget.querySelector("summary")?.focus();
          }
        }}>
          <summary data-active={(current(path,tools.href)||current(path,ranked.href))||undefined}><SideIcon name="more"/><span>More</span></summary>
          <div className="terminal-mobile-more-links">
            {[ranked,tools].map(item=><PrimaryLink key={item.href} item={item} path={path} onClick={event=>{const menu=event.currentTarget.closest("details");if(menu)menu.open=false;}}/>)}
          </div>
        </details>
      </nav>
      {overviewRef&&!collapsed&&<nav className="radar-reference-account overview-account-nav" aria-label="Portfolio and account"><span>Portfolio &amp; account</span><Link href="/account"><SideIcon name="sync"/><span>Account Sync</span></Link><Link href="/account"><SideIcon name="account"/><span>Profile Settings</span></Link><Link href="/notifications"><SideIcon name="settings"/><span>Notifications</span></Link><div className="overview-currency-row"><RankedIcon name="db"/><span>Currency</span><CurrencySelector/></div><button className="overview-theme-row" type="button" onClick={()=>{const root=document.documentElement;const theme=root.dataset.theme==="dark"?"light":"dark";root.dataset.theme=theme;try{localStorage.setItem("radar.theme",theme)}catch{}}}><span aria-hidden="true">☾</span><span>Dark Mode</span><i/></button></nav>}
      {referencePage && path!=="/market-movers" && !rankedRef && !marketsRef && !overviewRef && <nav className="radar-reference-account" aria-label="Portfolio and account">
        <span>Portfolio &amp; account</span>
        <Link href="/portfolio"><SideIcon name="overview"/><span>Paper portfolio</span></Link>
        <Link href="/account"><SideIcon name="account"/><span>Profile &amp; sync</span></Link>
        <Link href="/notifications/settings"><SideIcon name="settings"/><span>Notification settings</span></Link>
      </nav>}
      <div className="terminal-sidebar-spacer"/>
      {path==="/market-movers"&&!collapsed&&<div className="mover-sidebar-cards"><Link href="/account" className="mover-sync-card"><SideIcon name="sync"/><div><strong>Account Sync</strong><small>Portfolio and watchlist connections</small><small>Manage connection status →</small></div></Link><div className="mover-workspace-card"><strong>◇ Radar workspace</strong><p>Private research, market data, alerts and portfolio tracking.</p><Link href="/account"><SideIcon name="settings"/>Manage Settings</Link></div></div>}
      {rankedRef&&!collapsed&&<RankedMarketCard/>}{overviewRef&&!collapsed&&<OverviewSidebarStatus/>}
      <div className="terminal-sidebar-footer" hidden={rankedRef||marketsRef||overviewRef||undefined}>
        <Link className="terminal-settings-link" href="/account" aria-label="Account & sync" title={collapsed?"Account & sync":undefined} aria-current={path === "/account" ? "page" : undefined}><SideIcon name="account"/><span className="terminal-settings-label">Account &amp; sync</span></Link>
      </div>
    </aside>
    <div className="sage-content">
      <a className="radar-skip-link" href="#content">Skip to content</a>
      <SiteHeader title={title}/>
      <main id="content" tabIndex={-1} className="wrap radar-main">{intro && <div className="radar-reference-intro"><div><p className="radar-reference-title" aria-hidden="true">{intro[0]}</p><p>{intro[1]}</p></div>{path==="/watchlist" && <Link className="control" href="/notifications/settings">Alert settings</Link>}</div>}<WorkspaceFrame>{children}</WorkspaceFrame></main>
      <footer className="wrap radar-footer"><div><p className="radar-footer-brand">Stock Research Radar</p></div><Link href="/data-coverage" className="radar-footer-link">Sources &amp; coverage <span aria-hidden="true">↗</span></Link></footer>
    </div>
  </div>;
}
