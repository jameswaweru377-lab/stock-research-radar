import type { ReactElement } from "react";
import type { Result } from "../lib/market/htf-sweep-cisd";
import { fmtR } from "../lib/market/htf-sweep-cisd";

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
const htfMs = (v: Result["htfMinutes"]) => (typeof v === "number" ? v * 60_000 : v === "D" ? 86_400_000 : null);
/** Time left in the forming HTF candle, only while it is really forming now (as TradingView: realtime only). */
export function htfCountdown(result: Result, now?: number): string | null {
  const span = htfMs(result.htfMinutes);
  if (!result.htfCloseAt || now === undefined || span === null) return null;
  const left = result.htfCloseAt - now;
  if (left <= 0 || left > span) return null;
  const secs = Math.floor(left / 1000), hh = Math.floor(secs / 3600), mm = Math.floor((secs % 3600) / 60), ss = secs % 60, pad = (v: number) => String(v).padStart(2, "0");
  return (hh > 0 ? hh + ":" + pad(mm) : pad(mm)) + ":" + pad(ss);
}

type Props = {
  result: Result; offset: number; count: number; x: (i: number) => number; y: (p: number) => number;
  left: number; right: number; top: number; bottom: number; labels?: boolean;
  /** Place of an engine bar among the candles on screen, when several bars share one candle. */
  at?: (index: number) => number;
};

/** Research display only: marks come from a modelled engine, not an order, advice or a personalised alert. */
export function HtfCisdMarks({ result, offset, count, x, y, left, right, top, bottom, at }: Props) {
  const inside = (p: number) => Number.isFinite(p) && y(p) >= top && y(p) <= bottom;
  const clampY = (p: number) => Math.max(top, Math.min(bottom, y(p)));
  const vis = (i: number) => at ? at(i) : i - offset;
  const xAt = (i: number) => vis(i) < 0 ? left : vis(i) >= count ? right : x(vis(i));
  const shown = (from: number, to: number) => vis(to) >= 0 && vis(from) < count;
  const events = result.events.filter(e => vis(e.index) >= 0 && vis(e.index) < count);
  const exitAt = setupExitIndex(result), fillAt = new Map<number, number>(), cancelNote = new Map<number, string>();
  for (const e of result.events) { if (e.type === "buy" || e.type === "sell") fillAt.set(e.id, e.index); if (e.type === "cancel") cancelNote.set(e.id, e.note); }
  const last = result.size - 1, fmt = (p: number) => p.toFixed(Math.abs(p) < 1 ? 4 : 2);
  const setups = result.setups.filter(st => shown(st.index - 40, exitAt.get(st.id) ?? last)).slice(-6);
  return (
    <g data-htfcisd="marks" pointerEvents="none">
      {/* Untaken HTF liquidity: buy-side highs teal, sell-side lows red, from the bar that formed them. */}
      {result.liquidity.filter(q => inside(q.price) && vis(q.bar) < count).map((q, i) =>
        <line key={"liq" + i} data-htfcisd-liq={q.side} x1={xAt(q.bar)} x2={right} y1={y(q.price)} y2={y(q.price)} stroke={q.side === "buy" ? UP : DOWN} strokeWidth="1" opacity=".55" />)}
      {/* High and low of the last closed HTF candle. */}
      {result.prevHtf && [[result.prevHtf.h, result.prevHtf.hb], [result.prevHtf.l, result.prevHtf.lb]].filter(([p]) => inside(p)).map(([p, b], i) =>
        <line key={"ph" + i} x1={xAt(b)} x2={right} y1={y(p)} y2={y(p)} stroke="#9aa4b2" strokeWidth="1" opacity=".6" />)}
      {/* Swept extremes, while intact. */}
      {result.sweptExtremes.filter(e => inside(e.price) && shown(e.from, e.to ?? last)).map((e, i) =>
        <line key={"ext" + i} x1={xAt(e.from)} x2={e.to === null ? right : xAt(e.to)} y1={y(e.price)} y2={y(e.price)} stroke="#9aa4b2" strokeWidth="1" opacity=".45" />)}
      {setups.map(st => {
        const col = st.dir > 0 ? UP : DOWN, fill = fillAt.get(st.id), exit = exitAt.get(st.id), cancelled = cancelNote.get(st.id);
        const end = exit ?? last, xs = xAt(st.index), xe = exit === undefined ? right : Math.max(xs + 18, xAt(exit));
        const parts: ReactElement[] = [];
        if (st.zone && shown(st.zone.from, st.index)) {
          const zt = clampY(st.zone.top), zb = clampY(st.zone.bottom);
          parts.push(<rect key="zone" data-htfcisd-zone={st.zone.kind} x={xAt(st.zone.from)} y={zt} width={Math.max(4, xs - xAt(st.zone.from))} height={Math.max(2, zb - zt)} fill="#14b8a6" opacity=".16" stroke="#14b8a6" strokeOpacity=".5" />);
          if (st.tags.includes("Discount") || st.tags.includes("Premium")) parts.push(<text key="pd" x={xs + 4} y={(st.dir > 0 ? zb : zt) + (st.dir > 0 ? 11 : -4)} fontSize="9" fill="#9aa4b2">{st.tags.includes("Discount") ? "Discount" : "Premium"}</text>);
        }
        if (st.cisd && inside(st.cisd.price) && shown(st.cisd.bar, st.index)) parts.push(<g key="cisd"><line x1={xAt(st.cisd.bar)} x2={xs} y1={y(st.cisd.price)} y2={y(st.cisd.price)} stroke={col} strokeWidth="1" strokeDasharray="1 2" />
          <text x={xAt(st.cisd.bar) + 2} y={y(st.cisd.price) + (st.dir > 0 ? 10 : -3)} fontSize="9" fill={col}>{st.dir > 0 ? "+cisd" : "−cisd"}</text></g>);
        if (st.swept && inside(st.swept.price)) parts.push(<line key="swept" x1={xAt(st.swept.bar)} x2={xs} y1={y(st.swept.price)} y2={y(st.swept.price)} stroke={st.dir > 0 ? DOWN : UP} strokeWidth="1.2" />);
        if (!st.market && inside(st.entry)) {
          // Limit order: dashed line from the order bar to its fill or cancel bar.
          const lim = fill ?? (cancelled !== undefined ? exit : undefined), xl = lim === undefined ? right : Math.max(xs + 14, xAt(lim));
          parts.push(<g key="lim"><line x1={xs} x2={xl} y1={y(st.entry)} y2={y(st.entry)} stroke={col} strokeWidth="1" strokeDasharray="4 3" />
            <text x={xs + 8} y={y(st.entry) - 3} fontSize="9" fill={cancelled ? "#9aa4b2" : col}>{"LIMIT" + (cancelled ? " ✕ " + cancelled : fill === undefined && result.pendingDetail ? " · " + result.pendingDetail.barsLeft + " bars left" : "")}</text></g>);
        }
        if (fill !== undefined || st.market) {
          // Risk (red) and reward to TP2 (green) boxes from the entry bar to the exit.
          const xf = xAt(fill ?? st.index), w = Math.max(6, xe - xf);
          const box = (a: number, b: number, c: string, k: string) => <rect key={k} x={xf} y={Math.min(clampY(a), clampY(b))} width={w} height={Math.max(1, Math.abs(clampY(a) - clampY(b)))} fill={c} opacity=".14" />;
          parts.push(box(st.entry, st.stop, DOWN, "risk"), box(st.entry, st.tp2, UP, "reward"));
          const rows: [string, number, string][] = [["ENTRY", st.entry, col], ["SL", st.stop, DOWN], ["TP1", st.tp1, UP], ["TP2", st.tp2, UP], ["TP3", st.tp3, UP]];
          const hits = new Set(result.events.filter(e => e.id === st.id && (e.type === "tp1" || e.type === "tp2" || e.type === "tp3")).map(e => e.type.toUpperCase()));
          rows.filter(r => inside(r[1])).forEach(([label, p, c]) => parts.push(<g key={label}>
            <line x1={xf} x2={xf + w} y1={y(p)} y2={y(p)} stroke={hits.has(label) ? "#14b8a6" : c} strokeWidth="1" strokeDasharray={label === "ENTRY" ? undefined : "4 3"} opacity=".85" />
            <text x={Math.min(right - 4, xf + w + 3)} y={y(p) + 3} fontSize="9" fill={hits.has(label) ? "#14b8a6" : c} textAnchor={xf + w + 70 > right ? "end" : "start"}>{label}{hits.has(label) ? " ✓" : ""} {fmt(p)}</text></g>));
        }
        if (!shown(st.index, end)) return null;
        return <g key={"s" + st.id} data-htfcisd-setup={st.id}><title>{(st.dir > 0 ? "Long" : "Short") + " setup, score " + st.score + (st.tags ? ", " + st.tags : "") + ". Entry: " + st.entrySource + ". Stop: " + st.stopSource + ". TP3: " + st.tp3Source}</title>{parts}</g>;
      })}
      {events.map((e, k) => {
        const px = x(vis(e.index)), py = y(e.price);
        if (!Number.isFinite(py)) return null;
        if (e.type === "buy" || e.type === "sell") {
          const up = e.type === "buy", col = up ? UP : DOWN;
          return <g key={"e" + k}><title>{(up ? "Long" : "Short") + " entry at " + fmt(e.price) + ". " + e.note}</title>
            <path d={up ? `M${px},${py + 4} l-6,10 h12 z` : `M${px},${py - 4} l-6,-10 h12 z`} fill={col} />
            <text x={px} y={up ? py + 28 : py - 20} textAnchor="middle" fontSize="10" fontWeight="700" fill={col}>{up ? "BUY" : "SELL"}</text></g>;
        }
        if (e.type === "order") return <g key={"e" + k}><title>{e.note + " at " + fmt(e.price)}</title><path d={`M${px},${py - 6} l6,6 l-6,6 l-6,-6 z`} fill={e.dir > 0 ? UP : DOWN} opacity=".9" /></g>;
        if (e.type === "stop" || e.type === "tp3" || e.type === "reversal") {
          const r = e.r ?? 0, lab = (e.type === "tp3" ? "TP3 " : e.type === "reversal" ? "REV " : Math.abs(r) < 0.05 ? "BE " : "SL ") + (r >= 0 ? "+" : "−") + Math.abs(r).toFixed(1) + "R";
          const good = r > 0.05, col = good ? UP : Math.abs(r) < 0.05 ? "#9aa4b2" : DOWN, below = e.dir > 0 ? !good : good;
          return <text key={"e" + k} data-htfcisd-outcome={lab} x={px} y={below ? py + 13 : py - 6} textAnchor="middle" fontSize="9.5" fontWeight="600" fill={col} stroke="var(--chart-bg)" strokeWidth="2.5" paintOrder="stroke">{lab}</text>;
        }
        if (e.type === "tp1" || e.type === "tp2") return <circle key={"e" + k} cx={px} cy={py} r="2.5" fill={UP}><title>{e.note + " reached"}</title></circle>;
        return null;
      })}
    </g>
  );
}

/** HTF candles in the empty space right of the last bar, on the chart's own price scale, like TradingView's HTF panel. */
export function HtfCandlePanel({ result, x0, step, y, top, bottom, now }: { result: Result; x0: number; step: number; y: (p: number) => number; top: number; bottom: number; now?: number }) {
  const candles = result.htfCandles.slice(-8);
  if (!candles.length || step <= 0) return null;
  const pitch = step * 2.4, body = Math.max(3, step * 1.5), cy = (p: number) => Math.max(top, Math.min(bottom, y(p)));
  const label = htfName(result.htfMinutes), first = x0 + body / 2;
  const cisd = result.htfCisd && result.htfCisd.candle >= -candles.length ? result.htfCisd : null;
  const left = Math.min(...candles.map(c => cy(c.h))), low = Math.max(...candles.map(c => cy(c.l)));
  const clock = htfCountdown(result, now);
  return (
    <g data-htfcisd="htf-panel" pointerEvents="none">
      <title>{"Last " + candles.length + " " + label + " candles. Teal/red ticks: the candle swept the previous high/low."}</title>
      <text x={first + (candles.length - 1) * pitch / 2} y={Math.max(top + 10, left - (clock ? 20 : 8))} fontSize="10" textAnchor="middle" fill="#9aa4b2">{label}{clock && <tspan x={first + (candles.length - 1) * pitch / 2} dy="11">({clock})</tspan>}</text>
      {candles.map((c, k) => {
        const cx = first + k * pitch, up = c.c >= c.o, col = up ? "#26a69a" : "#ef5350", bt = cy(Math.max(c.o, c.c)), bb = cy(Math.min(c.o, c.c));
        return <g key={c.startTime || k} opacity={c.live ? .8 : 1}>
          <line x1={cx} x2={cx} y1={cy(c.h)} y2={cy(c.l)} stroke={col} strokeWidth="1" />
          <rect x={cx - body / 2} y={bt} width={body} height={Math.max(1, bb - bt)} fill={col} stroke={col} />
          {/* As the original: a swept previous high/low is marked from the previous candle to this one, at that level. */}
          {k > 0 && c.sweptHigh && <line x1={cx - pitch} x2={cx + body / 2} y1={cy(candles[k - 1].h)} y2={cy(candles[k - 1].h)} stroke={UP} strokeWidth="1.3" />}
          {k > 0 && c.sweptLow && <line x1={cx - pitch} x2={cx + body / 2} y1={cy(candles[k - 1].l)} y2={cy(candles[k - 1].l)} stroke={DOWN} strokeWidth="1.3" />}
        </g>;
      })}
      {cisd && <g><line x1={first + (candles.length + cisd.candle) * pitch - body} x2={first + (candles.length - 1) * pitch + body} y1={cy(cisd.price)} y2={cy(cisd.price)} stroke="#d7dde8" strokeWidth="1" opacity=".7" />
        <text x={first + (candles.length + cisd.candle) * pitch - body} y={cy(cisd.price) + (cisd.dir > 0 ? 11 : -4)} fontSize="9" fill="#d7dde8">{cisd.dir > 0 ? "+CISD" : "−CISD"}</text></g>}
      <text x={first + (candles.length - 1) * pitch / 2} y={Math.min(bottom - 14, low + 14)} fontSize="10" textAnchor="middle" fill="#9aa4b2">{clock ? `(${clock})` : label}{clock && <tspan x={first + (candles.length - 1) * pitch / 2} dy="11">{label}</tspan>}</text>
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

type Row = { k?: string; v?: string; c?: string; section?: string };
const MUTED = "#8793a4", NEUTRAL = "#e0a33a";
const gauge = (value: number, width = 8) => { const f = Math.round(Math.min(width, Math.max(0, value * width))); return "▰".repeat(f) + "▱".repeat(width - f); };
/** The dashboard rows, worded and ordered as TradingView's "HTF Sweep CISD Setups" v1.7.1. Exported for tests. */
export function dashboardRows(result: Result, now?: number): Row[] {
  const s = result.stats, fmt = (p: number) => p.toFixed(Math.abs(p) < 1 ? 4 : 2), t = result.trade, pend = result.pendingDetail;
  const dirCol = (d: number) => d > 0 ? UP : d < 0 ? DOWN : MUTED;
  const st = result.detail.stage;
  const stageCol = /^LONG ·|Sell-side swept/.test(st) ? UP : /^SHORT ·|Buy-side swept/.test(st) ? DOWN : / LIMIT /.test(st) ? NEUTRAL : MUTED;
  const nextCol = /^(Blocked|No data)/.test(result.detail.next) ? NEUTRAL : undefined;
  const total = s.trades, winRate = total ? s.wins / total : 0;
  const rows: Row[] = [
    { section: "— Now —" },
    { k: "Stage", v: st, c: stageCol }, { k: "Next", v: result.detail.next, c: nextCol }, { k: "Last", v: result.detail.lastEvent, c: MUTED },
    { section: "— Market —" },
    { k: "HTF Bias", v: biasName(result.bias), c: result.bias ? dirCol(result.bias) : MUTED }, { k: "Pair", v: result.config.pair }, { k: "HTF Close", v: htfCountdown(result, now) ?? "n/a" },
    { k: "Last Signal", v: result.last ? (result.last.dir > 0 ? "Long" : "Short") + " · " + result.last.score + " (" + (result.size - 1 - result.last.index) + ")" : "—", c: result.last ? dirCol(result.last.dir) : MUTED },
    { section: "— Setup —" },
    { k: "Model", v: result.config.model }, { k: "Entry", v: result.config.entry }, { k: "Stop", v: result.config.stop }, { k: "Filters", v: result.config.filters, c: result.config.filters === "Open" ? UP : NEUTRAL },
    { section: "— Trade —" },
  ];
  if (t) {
    const rr = t.rr1, pct = t.slPct;
    rows.push(
      { k: "Entry", v: (t.dir > 0 ? "Long @ " : "Short @ ") + fmt(t.entry), c: dirCol(t.dir) },
      { k: "SL", v: t.be ? "BE @ " + fmt(t.stop) : fmt(t.stop), c: t.be ? NEUTRAL : DOWN },
      { k: "TP1", v: (t.hit1 ? "✓ " : "") + fmt(t.tp1), c: t.hit1 ? "#14b8a6" : UP }, { k: "TP2", v: (t.hit2 ? "✓ " : "") + fmt(t.tp2), c: t.hit2 ? "#14b8a6" : UP }, { k: "TP3", v: fmt(t.tp3), c: UP },
      { k: "R:R", v: (Math.round(rr * 10) / 10) + "R", c: rr >= 1.5 ? UP : rr >= 1 ? NEUTRAL : DOWN },
      { k: "SL Dist", v: (Math.round(pct * 100) / 100) + "%", c: pct > 3 ? DOWN : pct > 1 ? NEUTRAL : UP });
  } else rows.push({ v: pend ? "Pending " + (pend.dir > 0 ? "long" : "short") + " @ " + fmt(pend.entry) + " · " + pend.since + " bars" : "Flat · waiting for signal", c: pend ? NEUTRAL : MUTED });
  const pf = s.profitFactor;
  rows.push(
    { section: "— Stats · All-Time —" },
    { k: "Trades", v: total ? String(total) : "—", c: total ? undefined : MUTED },
    { k: "Wins", v: total ? String(s.wins) : "—", c: total ? UP : MUTED }, { k: "Losses", v: total ? String(s.losses) : "—", c: total ? DOWN : MUTED },
    { k: "Win Rate", v: total ? (Math.round(winRate * 1000) / 10) + "%  " + gauge(winRate) : "—", c: !total ? MUTED : winRate >= .55 ? UP : winRate >= .45 ? NEUTRAL : DOWN },
    { k: "Net R", v: total ? fmtR(s.netR) + " · avg " + fmtR(s.avgR) : "—", c: !total ? MUTED : s.netR > 0 ? UP : s.netR < 0 ? DOWN : NEUTRAL },
    { k: "Profit F.", v: !total ? "—" : pf === null ? (s.wins ? "∞" : "—") : String(Math.round(pf * 100) / 100), c: !total || pf === null ? MUTED : pf >= 1.5 ? UP : pf >= 1 ? NEUTRAL : DOWN },
    { k: "Form", v: s.last10.length ? s.last10.map(w => w ? "▰" : "▱").join("") : "—", c: s.last10.length ? undefined : MUTED },
  );
  return rows;
}

export function HtfCisdDashboard({ result, x, y, now, collapsed = false, onToggle, maxWidth = 300, anchor = "top" }: { result: Result; x: number; y: number; now?: number; collapsed?: boolean; onToggle?: () => void; maxWidth?: number; anchor?: "top" | "bottom" }) {
  const rows = dashboardRows(result, now), shown = collapsed ? rows.slice(0, 4) : rows;
  const w = Math.max(200, Math.min(300, maxWidth)), rh = 14, head = 20, h = head + shown.length * rh + (collapsed ? 4 : 18);
  const color = result.bias > 0 ? "#0f766e" : result.bias < 0 ? "#9f2d3a" : "#334155";
  const fit = (v: string, max: number) => v.length > max ? v.slice(0, max - 1) + "…" : v;
  return (
    <g data-htfcisd="dashboard" transform={`translate(${x - w},${anchor === "bottom" ? y - h : y})`}>
      <title>Sweep CISD, adapted from HTF Sweep CISD Setups by WillyAlgoTrader (v1.7.1). Modelled research display, not advice or an order.</title>
      <rect width={w} height={h} rx="3" fill="var(--panel, #10141c)" opacity=".96" stroke="#334155" pointerEvents="none" />
      <g style={{ cursor: onToggle ? "pointer" : undefined }} pointerEvents={onToggle ? "all" : "none"} onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); onToggle?.(); }}>
        <rect width={w} height={head} rx="3" fill={color} />
        <text x={w / 2} y="14" fontSize="10.5" fontWeight="700" textAnchor="middle" fill="#fff">◆ Sweep CISD · {biasName(result.bias)}</text>
        <text x={w - 10} y="14" fontSize="11" textAnchor="end" fill="#fff">{collapsed ? "+" : "–"}</text>
      </g>
      <g pointerEvents="none">
        {shown.map((r, i) => {
          const ty = head + 11 + i * rh;
          if (r.section) return <text key={"sec" + i} x={w / 2} y={ty} fontSize="8.5" textAnchor="middle" fill="#64748b">{r.section}</text>;
          return <g key={i}>
            {i % 2 === 0 && <rect x="1" y={ty - 10} width={w - 2} height={rh} fill="#ffffff" opacity=".025" />}
            {r.k && <text x="6" y={ty} fontSize="9.5" fill={MUTED}>{r.k}</text>}
            <text x={r.k ? w - 6 : w / 2} y={ty} fontSize="9.5" textAnchor={r.k ? "end" : "middle"} fill={r.c ?? "var(--chart-text, #d7dde8)"}>{fit(r.v ?? "", Math.floor((r.k ? 46 : 56) * w / 300))}</text>
          </g>;
        })}
        {!collapsed && <text x={w / 2} y={h - 5} fontSize="8" textAnchor="middle" fill="#64748b">Sweep CISD · v1.7.1 · model output, not advice</text>}
      </g>
    </g>
  );
}
