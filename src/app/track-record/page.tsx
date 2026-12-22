import { PageCover } from "../../components/page-cover";
import type { Metadata } from "next";
import Link from "next/link";
import { TrackRecordCards } from "../../components/track-record-cards";
import { trackRecordNotes, trackRecordUpdated, verdictLabels, withResults } from "../../lib/track-record";
import { liveResults } from "../../lib/track-results-live.server";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Track record" };

const colourKey = [
  ["good", "supported", "For a market-beating list: the original test passed and genuinely prospective results also meet the evidence bar. The small-stock-jump warning is separately supported by historical evidence, not by a prospective trading test."],
  ["shop", "weak", "Some good signs, but not sure yet. Usually it passed in the test years but has too few new months, or its numbers could still be luck."],
  ["rest", "none", "The test ran and found nothing useful. The feature stays only as information, or was dropped."],
  ["health", "fell-back", "The opposite of what we hoped happened, clearly."],
  ["rest", "queued", "The rule is written down but no run has finished yet."],
] as const;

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
      <p>The warning on Movers about small-stock jumps is backed. Ranked has some evidence behind it, but needs more new months before we can be sure. Treat every list as a place to start research, never as advice to buy or sell.</p>
    </section>
    <section className="panel p-4 space-y-2" aria-label="What the colours mean">
      <h2 className="text-lg font-semibold">What the colours mean</h2>
      <ul className="record-key">{colourKey.map(([kind, verdict, text]) => <li key={verdict}><span data-kind={kind}>{verdictLabels[verdict]}</span><p>{text}</p></li>)}</ul>
      <p className="muted">The t number measures the strength of the result relative to its uncertainty. Around 2 or more is encouraging, but cannot prove an edge by itself; under 1 is weak evidence. The test period and independence matter too.</p>
    </section>
    <TrackRecordCards rows={trackRecord} labels={verdictLabels}/>
    <section className="panel p-4 space-y-2" aria-label="How to read this">
      <h2 className="text-lg font-semibold">How to read this</h2>
      <ul className="list-disc pl-5 space-y-1">{trackRecordNotes.map(note => <li key={note}>{note}</li>)}</ul>
      <p className="muted">More: <Link href="/methodology" prefetch={false} className="studio-link">Research methodology</Link> · <Link href="/ranked" prefetch={false} className="studio-link">Ranked</Link></p>
    </section>
  </section>;
}
