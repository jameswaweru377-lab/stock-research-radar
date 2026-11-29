import {handleWorkflowRequest} from "../../../../lib/studio/research-workflow.server";
export const dynamic="force-dynamic";
export const runtime="nodejs";
export const maxDuration=240;
export function GET(request:Request){return handleWorkflowRequest(request);}
export function POST(request:Request){return handleWorkflowRequest(request);}
