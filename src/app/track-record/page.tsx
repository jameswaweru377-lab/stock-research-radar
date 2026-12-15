import type { Metadata } from "next";
import Link from "next/link";
import { trackRecord, trackRecordNotes, trackRecordUpdated, verdictLabels } from "../../lib/track-record";

export const metadata: Metadata = { title: "Track record" };

/** What our tests found, in plain words. Static: it only changes when a new result is recorded. */
export default function TrackRecordPage() {
  const counts = (verdict: string) => trackRecord.filter(row => row.verdict === verdict).length;
  return <section className="space-y-4">
    <header className="space-y-1">
      <h1 className="text-2xl font-semibold">Track record</h1>
      <p className="muted">How well our lists have worked in tests, including what has not. Updated {trackRecordUpdated}.</p>
    </header>
    <section className="panel p-4 space-y-2" aria-label="Summary">
      <h2 className="text-lg font-semibold">The short version</h2>
      <p>Of {trackRecord.length} tests, {counts("supported")} is supported, {counts("weak")} is promising but not proven, and {counts("none") + counts("fell-back")} found nothing useful or worked the other way.</p>
      <p>Ranked is the only list with real evidence behind it, and even that needs more months before we can be sure. Treat every list as a place to start research, never as advice to buy or sell.</p>
    </section>
    <div className="panel studio-scroll" tabIndex={0} role="region" aria-label="Test results">
      <table className="data-table" style={{ minWidth: 0 }}>
        <thead><tr><th scope="col">Test</th><th scope="col">What we found</th><th scope="col">Result</th><th scope="col">Sure?</th><th scope="col">On the site</th></tr></thead>
        <tbody>{trackRecord.map(row => <tr key={row.name}>
          <th scope="row"><strong>{row.name}</strong><p className="muted text-xs">{row.question}</p></th>
          <td className="text-sm">{row.result}</td>
          <td><span className="studio-chip" data-tone={row.verdict === "supported" ? "positive" : row.verdict === "weak" ? "warning" : "negative"}>{verdictLabels[row.verdict]}</span></td>
          <td className="text-sm">{row.sure}</td>
          <td className="text-sm">{row.usedOnSite}</td>
        </tr>)}</tbody>
      </table>
    </div>
    <section className="panel p-4 space-y-2" aria-label="How to read this">
      <h2 className="text-lg font-semibold">How to read this</h2>
      <ul className="list-disc pl-5 space-y-1">{trackRecordNotes.map(note => <li key={note}>{note}</li>)}</ul>
      <p className="muted">More: <Link href="/methodology" prefetch={false} className="studio-link">Research methodology</Link> · <Link href="/ranked" prefetch={false} className="studio-link">Ranked</Link></p>
    </section>
  </section>;
}
