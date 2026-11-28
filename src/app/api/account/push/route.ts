import { createPushHandlers } from "../../../../lib/studio/web-push-server";
export const dynamic="force-dynamic";
export const runtime="nodejs";
const handlers=createPushHandlers();
export const GET=handlers.GET;
export const POST=handlers.POST;
