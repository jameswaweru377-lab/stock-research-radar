import {handleNativeCron} from "../../../../lib/studio/research-workflow.server";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=240;
export function GET(request:Request){return handleNativeCron(request,"discovery");}
