import type { Metadata } from "next";
import Link from "next/link";
import { workspaceGroups } from "../../lib/studio/workspace-navigation";

export const metadata: Metadata = { title: "Research tools" };

/** A reachable directory for the existing workspaces, without restoring the header menu. */
export default function ToolsPage() {
 return <section className="space-y-4">
  <header><h1 className="text-2xl font-semibold">Research tools</h1><p className="muted">Research, data, reports and workspace settings.</p></header>
  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
   {workspaceGroups.map(group=><section key={group.key} className="panel p-4 space-y-3">
    <h2 className="text-lg font-semibold">{group.title}</h2>
    <ul className="space-y-2">{group.links.map(([href,label])=><li key={href}><Link href={href} prefetch={false} className="studio-link">{label}</Link></li>)}</ul>
   </section>)}
   <section className="panel p-4 space-y-3"><h2 className="text-lg font-semibold">About the data</h2><ul className="space-y-2"><li><Link href="/track-record" prefetch={false} className="studio-link">Track record</Link></li><li><Link href="/paper-results" prefetch={false} className="studio-link">My practice results</Link></li><li><Link href="/methodology" prefetch={false} className="studio-link">Research methodology</Link></li></ul></section>
  </div>
 </section>;
}
