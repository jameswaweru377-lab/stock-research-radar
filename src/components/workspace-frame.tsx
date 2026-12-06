"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { routeMatches, workspaceForPath } from "../lib/studio/workspace-navigation";

/** The overview has its own approved composition and must not inherit these styles. */
export function WorkspaceFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const group = workspaceForPath(path);
  if (!group || path.startsWith("/chart/crypto/")) return <>{children}</>;
  return <div className="studio-page" data-workspace={group.key}>
    {group.links.length > 1 && !path.startsWith("/stocks/") && !path.startsWith("/discover/") && !["/market-analysis","/crypto-markets","/momentum-radar","/market-movers","/watchlist","/data-coverage","/screener","/account","/notifications","/notifications/settings"].includes(path) && <nav className="studio-subnav" aria-label={group.title + " tools"}>
      {group.links.map(([href, label]) => <Link href={href} key={href} prefetch={false}
        aria-current={routeMatches(path, href) ? "page" : undefined}>{label}</Link>)}
    </nav>}
    <div className="studio-page-content">{children}</div>
  </div>;
}
