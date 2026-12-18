import { PageCover } from "../../components/page-cover";
import type { Metadata } from "next";
import Link from "next/link";
import type { BusinessKind } from "../../lib/business-color";
import { archiveBucket } from "../../lib/studio/score-archive-r2";
import { jobState, readBeat, stateLabel, type JobKey } from "../../lib/job-heartbeat";
import { workspaceGroups } from "../../lib/studio/workspace-navigation";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Research tools" };

const kinds:Record<string,BusinessKind|"good">={research:"shop",market:"energy",watchlist:"health",portfolio:"good",reports:"media",settings:"rest",about:"money"};
/** A reachable directory for the existing workspaces, without restoring the header menu. */
/** Which background job stands behind a card. Cards without one show no badge. */
const jobFor:Record<string,JobKey>={"/market-discovery":"screen","/data-coverage":"screen","/nightly":"scores","/forward-test":"paper","/notifications":"alerts"};
export default async function ToolsPage() {
 const bucket=archiveBucket(),now=new Date(),states:Partial<Record<JobKey,ReturnType<typeof jobState>>>={};
 for(const job of new Set(Object.values(jobFor)))states[job]=jobState(job,await readBeat(bucket,job),now,job!=="screen"||process.env.RADAR_WORKFLOW_ENABLED==="true");
 return <section className="d-stack d-tight">
  <PageCover kind="tech" shape="map" title="All the tools" lede="Everything this site can do, in one place."/>
  <div className="tool-cards">
   {[...workspaceGroups.map(group=>({key:group.key as string,title:group.title as string,links:group.links as readonly (readonly [string,string])[]})),{key:"about",title:"How we know",links:[["/track-record","Track record"],["/paper-results","My practice results"],["/methodology","Research methodology"]] as const}].map(group=><section key={group.key} data-kind={kinds[group.key]??"rest"} data-wide={group.links.length>3||undefined}>
    <h2>{group.title}</h2><ul>{group.links.map(([href,label])=><li key={href}><Link href={href} prefetch={false}>{label}{jobFor[href]&&<span className="job-dot" data-state={states[jobFor[href]]}>{stateLabel[states[jobFor[href]]!]}</span>}</Link></li>)}</ul>
   </section>)}
  </div>
 </section>;
}
