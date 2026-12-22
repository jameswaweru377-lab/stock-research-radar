"use client";

import { NotificationBadge } from "./notification-badge";
import { AccountProfile } from "./account-profile";
import { CurrencySelector } from "./currency";
import { toggleTheme } from "./theme";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";

import { validStockSearchSymbol, type StockSearchRow } from "@/lib/market/stock-search";

type IconName = "bell" | "search" | "close" | "sun" | "moon";

function RadarIcon({ name }: { name: IconName }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {name === "bell" && <path d="M6 10a6 6 0 0 1 12 0v3l2 3H4l2-3v-3M10 19a2 2 0 0 0 4 0"/>}
      {name === "search" && <><circle cx="10.7" cy="10.7" r="6.6"/><path d="m16 16 4 4"/></>}
      {name === "close" && <path d="m6 6 12 12M18 6 6 18"/>}
      {name === "sun" && <><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></>}
      {name === "moon" && <path d="M20.1 15.2A8.8 8.8 0 0 1 8.8 3.9 8.9 8.9 0 1 0 20.1 15.2Z"/>}
    </svg>
  );
}

function subscribeTheme(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => observer.disconnect();
}

function isDarkTheme() {
  return document.documentElement.dataset.theme === "dark";
}

const nav = [
  ["/", "Today"], ["/market-analysis", "Markets"], ["/market-movers", "Movers"], ["/screener", "Screener"], ["/ranked", "Ranked"], ["/watchlist", "Watchlist"],
  ["/portfolio", "Portfolio"], ["/calendar", "Calendar"], ["/reports", "Reports"], ["/tools", "Tools"],
] as const;
/** Which menu item is lit. Pages with no item of their own belong to the nearest one. */
export function activeNav(path: string): string | undefined {
  if (path === "/") return "/";
  const home: Record<string, string> = { "/stocks": "/market-analysis", "/discover": "/market-analysis", "/nightly": "/reports", "/paper-results": "/portfolio", "/my-investment": "/portfolio" };
  const found = nav.find(([href]) => href !== "/" && (path === href || path.startsWith(href + "/")))?.[0];
  return found ?? Object.entries(home).find(([prefix]) => path === prefix || path.startsWith(prefix + "/"))?.[1] ?? "/tools";
}

export function BrandMark({ size = 30 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 30 30" aria-hidden="true"><circle cx="15" cy="15" r="15" fill="#ffbe0b"/><path d="M15 0a15 15 0 0 0 0 30z" fill="#17235e"/></svg>;
}

export function SiteHeader({privatePortfolio=false}:{privatePortfolio?:boolean}) {
  const pathname = usePathname();
  const router = useRouter();
  const searchDialog = useRef<HTMLDialogElement>(null);
  const searchTrigger = useRef<HTMLButtonElement>(null);
  const darkTheme = useSyncExternalStore(subscribeTheme, isDarkTheme, () => true);
  const active = activeNav(pathname);
  const [query,setQuery]=useState(""),[matches,setMatches]=useState<StockSearchRow[]>([]),[message,setMessage]=useState(""),[loading,setLoading]=useState(false);
  const request=useRef<AbortController|null>(null);
  useEffect(()=>()=>request.current?.abort(),[]);
  function resetResults(){request.current?.abort();setMatches([]);setMessage("");setLoading(false);}
  async function searchStocks(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    const term=query.trim();
    if(!term||term.length>80)return;
    resetResults();
    const controller=new AbortController();request.current=controller;setLoading(true);
    try{
      const response=await fetch("/api/market/stock-search?q="+encodeURIComponent(term),{cache:"no-store",signal:controller.signal});
      const data=await response.json();
      if(controller.signal.aborted)return;
      if(!response.ok||data.status!=="ok"||!Array.isArray(data.results)){
        setMessage(typeof data.reason==="string"?data.reason:"Stock search unavailable. Try again shortly.");return;
      }
      const rows=(data.results as StockSearchRow[]).filter(row=>validStockSearchSymbol(row?.symbol)&&typeof row.name==="string"&&typeof row.exchange==="string");
      if(validStockSearchSymbol(data.directSymbol)&&rows.some(row=>row.symbol===data.directSymbol)){
        searchDialog.current?.close();
        router.push("/stocks/"+encodeURIComponent(data.directSymbol));return;
      }
      setMatches(rows);
      setMessage(rows.length?"Choose the stock you meant.":"No matching stock found in the saved listings. Try another name or ticker.");
    }catch{if(!controller.signal.aborted)setMessage("Stock search unavailable. Try again shortly.");}
    finally{if(!controller.signal.aborted)setLoading(false);}
  }

  function openSearch(){searchDialog.current?.showModal();searchDialog.current?.querySelector("input")?.focus();}
  useEffect(()=>{
    const listener=(event:KeyboardEvent)=>{if((event.ctrlKey||event.metaKey)&&event.key.toLowerCase()==="k"){event.preventDefault();if(!searchDialog.current?.open)openSearch();}};
    window.addEventListener("keydown",listener);return()=>window.removeEventListener("keydown",listener);
  },[]);
  const list = useRef<HTMLElement>(null);
  // On phones the menu scrolls sideways: bring the current page's name into view.
  useEffect(()=>{const item=list.current?.querySelector<HTMLElement>("[aria-current]");if(item&&list.current)list.current.scrollLeft=item.offsetLeft-list.current.offsetLeft-16;},[active]);
  return (
    <header className="d-top">
      <div className="d-wrap d-top-row">
        <Link href="/" className="d-brand"><BrandMark/>Research Radar</Link>
        <nav className="d-nav" aria-label="Main" ref={list}>{nav.map(([href, label]) => <Link key={href} href={href === "/portfolio" && privatePortfolio ? "/my-investment" : href} prefetch={false} aria-current={active === href ? "page" : undefined}>{label}</Link>)}</nav>
        <div className="d-tools">
          <CurrencySelector segmented/>
          <button ref={searchTrigger} type="button" className="radar-icon-button" aria-label="Search stocks" title="Search stocks (Ctrl K)" onClick={openSearch}><RadarIcon name="search" /></button>
          <dialog ref={searchDialog} aria-label="Search stocks" onClose={() => {resetResults();setQuery("");searchTrigger.current?.focus();}} className="d-search">
            <div className="d-between"><h2 className="d-h2">Find a stock</h2><button type="button" className="radar-icon-button" aria-label="Close search" onClick={() => searchDialog.current?.close()}><RadarIcon name="close" /></button></div>
            <form role="search" onSubmit={searchStocks}>
              <label htmlFor="global-search" className="sr-only">Find a symbol or company</label>
              <input id="global-search" name="q" type="search" placeholder="Company or ticker" maxLength={80} required autoComplete="off" value={query} onChange={event=>{resetResults();setQuery(event.target.value);}} />
              <button className="d-btn" type="submit" disabled={loading||!query.trim()}>{loading?"Searching…":"Search"}</button>
            </form>
            <p className="d-note d-search-status" role="status">{loading?"Searching saved listings…":message||"Open a matching stock by company name or ticker."}</p>
            {matches.length>0&&<ul className="d-stock-search-results" aria-label="Matching stocks">{matches.map(row=><li key={row.symbol}><Link href={"/stocks/"+encodeURIComponent(row.symbol)} prefetch={false} onClick={()=>searchDialog.current?.close()}><span><strong>{row.symbol}</strong><small>{row.name}</small></span><span>{row.exchange} ↗</span></Link></li>)}</ul>}
          </dialog>
          <Link href="/notifications" className="radar-icon-button" aria-label="Notifications" title="Notifications" aria-current={pathname === "/notifications" ? "page" : undefined}>
            <RadarIcon name="bell" /><NotificationBadge />
          </Link>
          <button className="radar-icon-button" type="button" onClick={toggleTheme} aria-label="Toggle light or dark theme" title={darkTheme ? "Switch to light theme" : "Switch to dark theme"} aria-pressed={darkTheme}>
            <span className="radar-theme-moon"><RadarIcon name="moon" /></span>
            <span className="radar-theme-sun"><RadarIcon name="sun" /></span>
          </button>
          <AccountProfile expanded/>
        </div>
      </div>
    </header>
  );
}
