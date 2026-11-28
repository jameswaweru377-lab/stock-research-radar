import { createOnlineBacktestHandlers } from "../../../../../lib/studio/online-backtest";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 60;
const handlers = createOnlineBacktestHandlers();
export const GET = handlers.GET;
export const POST = handlers.POST;
