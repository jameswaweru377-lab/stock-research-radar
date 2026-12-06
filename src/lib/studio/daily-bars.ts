import type {TechnicalBar} from "./technical";
const nyDate=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"});
const nyTime=new Intl.DateTimeFormat("en-GB",{timeZone:"America/New_York",hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23"});
const weekday=(day:string)=>![0,6].includes(new Date(day+"T00:00:00Z").getUTCDay());
const validDay=(day:string)=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day;
type DailyBar=TechnicalBar;
export function normalizeDailyBars(raw: unknown, start: string, end: string): DailyBar[] {
  if (!Array.isArray(raw) || raw.length > 280) throw new Error("Invalid daily bar count.");
  const result: DailyBar[] = [];
  let previous = "";
  for (const bar of raw) {
    if (!bar || typeof bar !== "object" || typeof bar.t !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.0+)?(?:Z|[+-]\d{2}:\d{2})$/.test(bar.t) ||
        !validDay(bar.t.slice(0, 10)) || !Number.isFinite(Date.parse(bar.t))) throw new Error("Invalid daily bar timestamp.");
    const instant = new Date(bar.t);
    const date = nyDate.format(instant);
    const { o, h, l, c, v } = bar as { o: number; h: number; l: number; c: number; v: number };
    if (date < start || date > end || date <= previous || !weekday(date) || nyTime.format(instant) !== "00:00:00" ||
        ![o, h, l, c].every(n => typeof n === "number" && Number.isFinite(n) && n > 0) ||
        h < Math.max(o, l, c) || l > Math.min(o, h, c) || typeof v !== "number" || !Number.isFinite(v) || v < 0) {
      throw new Error("Invalid, duplicate or out-of-range daily IEX bar.");
    }
    result.push({ date, open: o, high: h, low: l, close: c, volume: v });
    previous = date;
  }
  return result;
}
