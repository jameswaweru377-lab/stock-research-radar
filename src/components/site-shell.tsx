"use client";
import { usePathname } from "next/navigation";
import Link from "next/link";
import { SiteHeader } from "./site-header";
import { WorkspaceFrame } from "./workspace-frame";
export function SiteShell({children}:{children:React.ReactNode}){
  const path=usePathname();
  if(path==="/login")return <>{children}</>;
  return <div className="radar-shell"><div className="sage-content"><a className="radar-skip-link" href="#content">Skip to content</a><SiteHeader/><main id="content" tabIndex={-1} className="wrap radar-main"><WorkspaceFrame>{children}</WorkspaceFrame></main><footer className="wrap radar-footer"><div><p className="radar-footer-brand">Stock Research Radar</p></div><Link href="/data-coverage" className="radar-footer-link">Sources &amp; coverage <span aria-hidden="true">↗</span></Link></footer></div></div>;
}
