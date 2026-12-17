import Link from "next/link";
import type { Metadata } from "next";
import { CloudSync } from "@/components/cloud-sync";
import { ThemePicker } from "@/components/theme-picker";
import { WorkspacePreferences } from "@/components/workspace-preferences";

export const metadata: Metadata = { title: "Account & backup", robots: { index: false, follow: false } };
const marketTools = [
  ["/market-regime", "energy", "Is the market calm or stormy?", "Which way it is heading and how rough it has been. You can also check your own price file."],
  ["/market-discovery", "shop", "What the daily scan found", "New names worth studying, after each full session."],
  ["/strategy-lab", "coin", "Strategy lab", "Try an idea on past prices before you believe it."],
  ["/market-data", "health", "Splits and dividends", "What a company did to its shares, so old and new prices compare fairly."],
  ["/data-coverage", "money", "Where the data comes from", "Every source, and what is still missing."],
] as const;

export default function AccountPage() {
  return <div className="d-stack"><CloudSync /><ThemePicker/>
    <section className="d-col" aria-labelledby="preferences-title"><h2 id="preferences-title" className="d-h2">Workspace preferences</h2><WorkspacePreferences/></section>
    <section className="d-col" aria-labelledby="market-tools-title"><h2 id="market-tools-title" className="d-h2">Market data and technical tools</h2>
      <nav aria-label="Market settings" className="market-tools">{marketTools.map(([href, kind, title, text]) => <Link key={href} href={href} data-kind={kind}><b>{title}</b><span>{text}</span></Link>)}</nav>
    </section></div>;
}
