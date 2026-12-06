"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { workspaceForPath } from "../lib/studio/workspace-navigation";

/** The overview has its own approved composition and must not inherit these styles. */
export function WorkspaceFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const group = workspaceForPath(path);
  if (!group || path.startsWith("/chart/crypto/")) return <>{children}</>;
  return <div className="studio-page" data-workspace={group.key}>
    <div className="studio-page-content">{children}</div>
  </div>;
}
