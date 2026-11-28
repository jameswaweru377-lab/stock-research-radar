import { isSecUserAgentConfigured } from "./sec/client";
/** Configuration presence is not evidence that an upstream source works. */
export type SystemStatus = {
  status: "ok";
  researchMode: "demo" | "configured-research";
  liveExecution: false;
  marketFeed: "unavailable" | "configured-unverified";
  historicalFeed: "disabled" | "configured-unverified";
  secFilings: "unavailable" | "configured-unverified";
  cloudSync: "disabled" | "configured-unverified";
  pythonApi: "unavailable" | "configured-unverified";
};
export function systemStatus(env: Record<string, string | undefined> = process.env): SystemStatus {
  const present = (key: string) => Boolean(env[key]?.trim());
  const quote = present("ALPACA_API_KEY") && present("ALPACA_API_SECRET");
  const sec = isSecUserAgentConfigured(env.SEC_USER_AGENT);
  const cloud = env.RADAR_CLOUD_SYNC_ENABLED === "true" && /^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(env.SUPABASE_URL ?? "") && /^sb_publishable_[A-Za-z0-9_-]{20,200}$/.test(env.SUPABASE_PUBLISHABLE_KEY ?? "");
  return { status: "ok", researchMode: quote || sec ? "configured-research" : "demo", liveExecution: false,
    marketFeed: quote ? "configured-unverified" : "unavailable", historicalFeed: quote && env.ALPACA_HISTORY_ENABLED === "true" ? "configured-unverified" : "disabled", secFilings: sec ? "configured-unverified" : "unavailable", cloudSync: cloud ? "configured-unverified" : "disabled", pythonApi: /^https:\/\/[a-z0-9-]+\.up\.railway\.app\/?$/.test(env.RADAR_BACKEND_ORIGIN ?? "") ? "configured-unverified" : "unavailable" };
}
