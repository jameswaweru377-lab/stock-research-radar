import Link from "next/link";

export default function NotFound() {
  return <section className="panel space-y-4 p-6"><h1 className="text-3xl font-semibold">Research page unavailable</h1><p className="muted">This page or symbol is outside the current research coverage.</p><Link className="action" href="/screener">Open screener</Link></section>;
}
