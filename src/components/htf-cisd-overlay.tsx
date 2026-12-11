import type { Result } from "../lib/market/htf-sweep-cisd";
import { entryNames } from "../lib/market/htf-sweep-cisd";

export const intervalSeconds = (interval: string): number => {
  const m = /^(\d+)\s*([smhdwM])/.exec(interval.trim());
  if (!m) return 86400;
  const n = Number(m[1]);
  const unit = m[2] === "s" ? 1 : m[2] === "m" ? 60 : m[2] === "h" ? 3600 : m[2] === "d" ? 86400 : m[2] === "w" ? 604800 : 2592000;
  return n * unit;
};

const UP = "#16a36a", DOWN = "#dc5360";
const htfName = (v: Result["htfMinutes"]) => (typeof v === "number" ? (v >= 60 ? v / 60 + "h" : v + "m") : v);
const biasName = (b: number) => (b > 0 ? "Bullish" : b < 0 ? "Bearish" : "Neutral");

type Props = {
  result: Result; offset: number; count: number; x: (i: number) => number; y: (p: number) => number;
  left: number; right: number; top: number; bottom: number; labels?: boolean;
};

/** Research display only: marks come from a modelled engine, not an order, advice or a personalised alert. */
export function HtfCisdMarks({ result, offset, count, x, y, left, right, top, bottom }: Props) {
  const inside = (p: number) => Number.isFinite(p) && y(p) >= top && y(p) <= bottom;
  const events = result.events.filter(e => e.index - offset >= 0 && e.index - offset < count);
  const lines = result.setups.slice(-3);
  const live = result.open ?? result.pending;
  const exitAt = setupExitIndex(result);
  return (
    <g data-htfcisd="marks" pointerEvents="none">
      {[...result.levels.highs, ...result.levels.lows].filter(inside).map((p, i) =>
        <line key={"l" + i} x1={left} x2={right} y1={y(p)} y2={y(p)} stroke="#38bdf8" strokeWidth="1" strokeDasharray="2 5" opacity=".45" />)}
      {lines.map(s => {
        const from = Math.max(0, s.index - offset);
        if (s.index - offset >= count) return null;
        const exit = exitAt.get(s.id);
        // A finished trade's levels stop at the bar where it ended; only a live one runs to the right edge.
        if (exit !== undefined && exit - offset < 0) return null;
        const end = exit === undefined ? right : Math.min(right, Math.max(x(from) + 24, x(exit - offset)));
        const col = s.dir > 0 ? UP : DOWN;
        const rows: [string, number, string][] = [["ENTRY", s.entry, col], ["SL", s.stop, DOWN], ["TP1", s.tp1, UP], ["TP2", s.tp2, UP], ["TP3", s.tp3, UP]];
        return <g key={"s" + s.id}><title>{(s.dir > 0 ? "Long" : "Short") + " setup, score " + s.score + ", " + s.tags + ". Entry at " + entryNames[s.entrySource as keyof typeof entryNames]}</title>
          {rows.filter(r => inside(r[1])).map(([label, p, c]) => <g key={label}>
            <line x1={x(from)} x2={end} y1={y(p)} y2={y(p)} stroke={c} strokeWidth="1.2" strokeDasharray={label === "ENTRY" ? undefined : "4 3"} opacity=".85" />
            <text x={Math.min(right - 4, end + 4)} y={y(p) + 3} fontSize="9.5" fill={c} textAnchor={end + 60 > right ? "end" : "start"}>{label} {p.toFixed(p < 1 ? 4 : 2)}</text></g>)}
        </g>;
      })}
      {events.map((e, k) => {
        const px = x(e.index - offset), py = y(e.price);
        if (!Number.isFinite(py)) return null;
        if (e.type === "buy" || e.type === "sell") {
          const up = e.type === "buy", col = up ? UP : DOWN;
          const ty = up ? py + 16 : py - 16;
          return <g key={"e" + k}><title>{(up ? "BUY" : "SELL") + " signal at " + e.price.toFixed(2) + ". " + e.note}</title>
            <path d={up ? `M${px},${py + 4} l-6,10 h12 z` : `M${px},${py - 4} l-6,-10 h12 z`} fill={col} />
            <text x={px} y={ty + (up ? 12 : -4)} textAnchor="middle" fontSize="10" fontWeight="700" fill={col}>{up ? "BUY" : "SELL"}</text></g>;
        }
        if (e.type === "order") return <g key={"e" + k}><title>{"Limit order placed at " + e.price.toFixed(2)}</title><path d={`M${px},${py - 5} l5,5 l-5,5 l-5,-5 z`} fill="none" stroke={e.dir > 0 ? UP : DOWN} strokeWidth="1.4" /></g>;
        const good = e.type === "tp1" || e.type === "tp2" || e.type === "tp3";
        const lab = e.type === "breakeven" ? "BE" : e.type === "stop" ? "SL" : e.type === "tp1" ? "TP1" : e.type === "tp2" ? "TP2" : e.type === "tp3" ? "TP3" : null;
        if (!lab) return null;
        return <g key={"e" + k}><title>{e.note}</title><circle cx={px} cy={py} r="2.5" fill={good ? UP : DOWN} /><text x={px + 4} y={py - 4} fontSize="9" fill={good ? UP : DOWN}>{lab}</text></g>;
      })}
      {live && <title>Live setup</title>}
    </g>
  );
}

const exitTypes = new Set(["stop", "tp3", "cancel", "reversal"]);
/** Bar index where each finished setup ended (stopped, final target, cancelled or reversed). Live setups are absent. */
export function setupExitIndex(result: Result): Map<number, number> {
  const out = new Map<number, number>();
  for (const e of result.events) if (exitTypes.has(e.type)) out.set(e.id, e.index);
  return out;
}

export function HtfCisdDashboard({ result, x, y }: { result: Result; x: number; y: number }) {
  // Only a live trade or a waiting limit is shown as the trade; an old, finished setup is not current.
  const s = result.stats, setup = result.open, pend = result.pending;
  const fmt = (p: number) => p.toFixed(p < 1 ? 4 : 2);
  const rows: [string, string, string?][] = [
    ["Now", result.stage],
    ["Market", biasName(result.bias) + " · HTF " + htfName(result.htfMinutes)],
    ["Last", result.last ? (result.last.dir > 0 ? "▲ BUY" : "▼ SELL") + " · score " + result.last.score + (setup || pend ? "" : " · ended") : "None yet", result.last ? (result.last.dir > 0 ? UP : DOWN) : undefined],
    ["Trade", setup ? "In " + fmt(setup.entry) + " · SL " + fmt(setup.stop) : pend ? "Limit " + fmt(pend.entry) + " · SL " + fmt(pend.stop) : "None open"],
    ["Targets", setup ? fmt(setup.tp1) + " / " + fmt(setup.tp2) + " / " + fmt(setup.tp3) : "—"],
    ["Stats", s.trades ? s.trades + " trades · " + s.wins + "W/" + s.losses + "L · " + s.avgR.toFixed(2) + "R avg" : "No closed trades"],
    ["Next", result.next],
  ];
  const w = 232, h = 18 + rows.length * 15;
  return (
    <g data-htfcisd="dashboard" transform={`translate(${x - w},${y})`} pointerEvents="none">
      <title>HTF Sweep + CISD, adapted from WillyAlgoTrader. Modelled research display, not advice or an order.</title>
      <rect width={w} height={h} rx="4" fill="var(--panel, #10141c)" opacity=".86" stroke="#38bdf8" strokeOpacity=".5" />
      <text x="8" y="13" fontSize="10" fontWeight="700" fill="#38bdf8">HTF Sweep + CISD</text>
      {rows.map(([k, v, c], i) => <g key={k}><text x="8" y={30 + i * 15} fontSize="9.5" fill="#8793a4">{k}</text>
        <text x="58" y={30 + i * 15} fontSize="9.5" fill={c ?? "var(--chart-text, #d7dde8)"}>{v.length > 34 ? v.slice(0, 33) + "…" : v}</text></g>)}
    </g>
  );
}
