import Link from "next/link";
import type { Metadata } from "next";
import { CloudSync } from "@/components/cloud-sync";
import { WorkspacePreferences } from "@/components/workspace-preferences";

export const metadata: Metadata = { title: "Account & backup", robots: { index: false, follow: false } };
export default function AccountPage() {
  return <div className="studio-stack"><h1 className="sr-only">Settings</h1><CloudSync /><details className="panel terminal-content-card"><summary>Workspace preferences</summary><WorkspacePreferences/></details>
    <details className="panel terminal-content-card">
      <summary>Market data &amp; technical tools</summary>
      <nav aria-label="Market settings" className="flex flex-wrap gap-2">
        <Link className="control" href="/market-regime">Market engine &amp; CSV analysis</Link>
        <Link className="control" href="/market-data">Corporate actions</Link>
        <Link className="control" href="/strategy-lab">Strategy Lab</Link>
        <Link className="control" href="/market-discovery">Daily market discovery</Link>
        <Link className="control" href="/data-coverage">Data sources &amp; coverage</Link>
      </nav>
    </details></div>;
}
