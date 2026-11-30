import { hasNewsCoverage } from "./news-scope";
import type { CompanyResearch, StudioSnapshot } from "./types";

export const snapshotWindowMs = 15 * 60_000;
export function readStudioSnapshot(payload: unknown): StudioSnapshot | null {
  const value = payload && typeof payload === "object" && "snapshot" in payload ? payload.snapshot : payload;
  if (!value || typeof value !== "object") return null;
  const data = value as Partial<StudioSnapshot>;
  const valid = data.liveExecution === false && typeof data.generatedAt === "string" &&
    Number.isFinite(Date.parse(data.generatedAt)) && !!data.market?.performance &&
    Array.isArray(data.market.performance.points) && !!data.market.performance.returns &&
    Array.isArray(data.companies) && data.companies.every(company =>
      typeof company.symbol === "string" && !!company.performance?.returns && Array.isArray(company.performance.points) &&
      !!company.fundamentals && Array.isArray(company.reasons) && Array.isArray(company.cautions)) &&
    !!data.news && Array.isArray(data.news.items) && data.news.items.every(item => Array.isArray(item.symbols)) &&
    !!data.report && Array.isArray(data.report.bullets);
  return valid ? data as StudioSnapshot : null;
}

export function researchPriority(company: CompanyResearch | undefined, snapshot: StudioSnapshot | null, now: number): number | null {
  if (!company || !snapshot || snapshot.news.status !== "ok" || !hasNewsCoverage(snapshot.news,company.symbol,!!company.discovery) || company.status !== "researched" ||
      company.performance.status !== "ok" || company.fundamentals.status !== "ok" ||
      company.score === null || !Number.isFinite(company.score) || company.score < 0 || company.score > 100) return null;
  const snapshotAt = Date.parse(snapshot.generatedAt);
  const newsAt = Date.parse(snapshot.news.retrievedAt ?? "");
  if (![snapshotAt, newsAt].every(time => Number.isFinite(time) && time <= now && now - time <= snapshotWindowMs)) return null;
  return company.score;
}

export type ChartPoint = { date: string; value: number };
export function chartCoordinates(data: ChartPoint[], width: number, height: number, padding = 2, timeAxis = false) {
  const valid = data.filter(point => Number.isFinite(point.value) && Number.isFinite(Date.parse(point.date)));
  if (valid.length < 2) return null;
  const min = Math.min(...valid.map(point => point.value));
  const max = Math.max(...valid.map(point => point.value));
  const spread = max - min;
  const start=Date.parse(valid[0].date),end=Date.parse(valid[valid.length-1].date);
  if(timeAxis&&(end<=start||valid.some((point,i)=>i>0&&Date.parse(point.date)<=Date.parse(valid[i-1].date))))return null;
  const points = valid.map((point, index) => ({
    x: padding + (timeAxis?(Date.parse(point.date)-start)/(end-start):index/(valid.length-1)) * (width - 2 * padding),
    y: spread ? height - padding - ((point.value - min) / spread) * (height - 2 * padding) : height / 2,
  }));
  return { points, min, max, first: valid[0], last: valid[valid.length - 1] };
}
