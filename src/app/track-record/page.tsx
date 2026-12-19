import { PageCover } from "../../components/page-cover";
import type { Metadata } from "next";
import Link from "next/link";
import { TrackRecordCards } from "../../components/track-record-cards";
import { trackRecordNotes, trackRecordUpdated, verdictLabels, withResults } from "../../lib/track-record";
import { liveResults } from "../../lib/track-results-live.server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Track record" };

/** What our tests found, in plain words. New results appear on their own: finished runs publish them and this page reads them live. */
export default async function TrackRecordPage() {
  const live = await liveResults(), trackRecord = withResults(live);
  const stamp = Object.values(live).map(v => v.recordedAt ?? "").filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().pop();
  const updated = stamp && Date.parse(stamp) > Date.parse(trackRecordUpdated) ? new Date(stamp + "T12:00:00Z").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : trackRecordUpdated;
  const counts = (verdict: string) => trackRecord.filter(row => row.verdict === verdict).length;
  return <section className="d-stack d-tight">
    <PageCover kind="money" shape="stair" title="Does any of this work?" lede={"We test our own lists and write down every result, good or bad. Updated " + updated + "."}/>
    <section className="d-col record-summary" aria-label="Summary">
      <div className="record-bar" role="img" aria-label={`${counts("supported")} supported, ${counts("weak")} not proven yet, ${counts("none")} found nothing, ${counts("fell-back")} worked the other way, ${counts("queued")} not tested yet`}>{([["supported", "good"], ["weak", "shop"], ["none", "rest"], ["fell-back", "health"], ["queued", "rest"]] as const).map(([verdict, kind]) => counts(verdict) > 0 && <div key={verdict} data-kind={kind} style={{ flexGrow: counts(verdict) }}><b>{counts(verdict)}</b><span>{verdictLabels[verdict]}</span></div>)}</div>
      <p>Ranked is the only list with some evidence behind it, and even that needs more months before we can be sure. Treat every list as a place to start research, never as advice to buy or sell.</p>
    </section>
    <TrackRecordCards rows={trackRecord} labels={verdictLabels}/>
    <section className="panel p-4 space-y-2" aria-label="How to read this">
      <h2 className="text-lg font-semibold">How to read this</h2>
      <ul className="list-disc pl-5 space-y-1">{trackRecordNotes.map(note => <li key={note}>{note}</li>)}</ul>
      <p className="muted">More: <Link href="/methodology" prefetch={false} className="studio-link">Research methodology</Link> · <Link href="/ranked" prefetch={false} className="studio-link">Ranked</Link></p>
    </section>
  </section>;
}
