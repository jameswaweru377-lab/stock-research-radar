import type {StudioSnapshot} from "./types";

export function isStudioSnapshot(value: unknown): value is StudioSnapshot {
  if (!value || typeof value !== "object") return false;
  const data = value as Partial<StudioSnapshot>;
  return data.liveExecution === false && typeof data.generatedAt === "string" && Number.isFinite(Date.parse(data.generatedAt)) &&
    typeof data.summary === "string" && !!data.market?.performance && Array.isArray(data.market.performance.points) && !!data.market.performance.returns &&
    Array.isArray(data.companies) && data.companies.every(company => !!company.performance?.returns && Array.isArray(company.performance.points) && !!company.fundamentals && Array.isArray(company.reasons) && Array.isArray(company.cautions)) &&
    !!data.news && Array.isArray(data.news.items) && data.news.items.every(item => Array.isArray(item.symbols)) && !!data.report && Array.isArray(data.report.bullets);
}
