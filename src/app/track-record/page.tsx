import { PageCover } from "../../components/page-cover";
import type { Metadata } from "next";
import Link from "next/link";
import { trackRecord, trackRecordNotes, trackRecordUpdated, verdictLabels } from "../../lib/track-record";

export const metadata: Metadata = { title: "Track record" };

/** What our tests found, in plain words. Static: it only changes when a new result is recorded. */
export default function TrackRecordPage() {
  const counts = (verdict: string) => trackRecord.filter(row => row.verdict === verdict).length;
  return <section className="d-stack d-tight">
    <PageCover kind="money" shape="stair" title="Does any of this work?" lede={"We test our own lists and write down every result, good or bad. Updated " + trackRecordUpdated + "."}/>
    <section className="d-col record-summary" aria-label="Summary">
      <div className="record-bar" role="img" aria-label={`${counts("supported")} supported, ${counts("weak")} not proven yet, ${counts("none")} found nothing, ${counts("fell-back")} worked the other way, ${counts("queued")} not tested yet`}>{([["supported", "good"], ["weak", "shop"], ["none", "rest"], ["fell-back", "health"], ["queued", "rest"]] as const).map(([verdict, kind]) => counts(verdict) > 0 && <div key={verdict} data-kind={kind} style={{ flexGrow: counts(verdict) }}><b>{counts(verdict)}</b><span>{verdictLabels[verdict]}</span></div>)}</div>
      <p>Ranked is the only list with real evidence behind it, and even that needs more months before we can be sure. Treat every list as a place to start research, never as advice to buy or sell.</p>
    </section>
    <ul className="record-cards" aria-label="Test results">{trackRecord.map(row => <li key={row.name} className="d-block" data-kind={row.verdict === "supported" ? "good" : row.verdict === "weak" ? "shop" : row.verdict === "fell-back" ? "health" : "rest"} data-soft>
      <span>{verdictLabels[row.verdict]}</span><h2>{row.question}</h2><p>{row.result}</p><dl><div><dt>Test</dt><dd>{row.name}</dd></div><div><dt>Confidence in this result</dt><dd>{row.sure}</dd></div><div><dt>On the site</dt><dd>{row.usedOnSite}</dd></div><div><dt>Next check</dt><dd>{row.next}</dd></div></dl></li>)}</ul>
    <section className="panel p-4 space-y-2" aria-label="How to read this">
      <h2 className="text-lg font-semibold">How to read this</h2>
      <ul className="list-disc pl-5 space-y-1">{trackRecordNotes.map(note => <li key={note}>{note}</li>)}</ul>
      <p className="muted">More: <Link href="/methodology" prefetch={false} className="studio-link">Research methodology</Link> · <Link href="/ranked" prefetch={false} className="studio-link">Ranked</Link></p>
    </section>
  </section>;
}
