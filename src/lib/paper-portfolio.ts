import { normalizeSymbol } from "./data/symbol";

export const portfolioStorageKey = "radar.paper-portfolio.v1";
export const paperLimits = {
  positionPercent: 15,
  sectorPercent: 30,
  drawdownPercent: 15,
  maxInitialCashCents: 100_000_000,
  maxPriceCents: 10_000_000,
  maxShares: 1_000_000,
} as const;
export const paperSectors = [
  "Healthcare", "Technology", "Consumer discretionary", "Consumer staples",
  "Industrials", "Financials", "Energy", "Materials", "Utilities",
  "Communication services", "Real estate", "Other",
] as const;

const MAX_VALUE_CENTS = 100_000_000_000;
const MAX_EVENTS = 2_000;
type StorageLike = Pick<Storage, "getItem" | "setItem">;
export type Outcome<T> = { ok: true; value: T } | { ok: false; error: string };
export type OrderInput = { side: "buy" | "sell"; symbol: string; sector: string; quantity: number; priceCents: number; feeCents: number };
export type Position = { symbol: string; sector: string; quantity: number; markCents: number; markedAt: string };
type EventBalances = { cashAfterCents: number; equityAfterCents: number };
export type PortfolioEvent = EventBalances & (
  | { kind: "start"; at: string; cashCents: number }
  | { kind: "fill"; at: string; order: OrderInput }
  | { kind: "mark"; at: string; symbol: string; priceCents: number }
  | { kind: "kill"; at: string; enabled: boolean }
);
export type Portfolio = {
  cashCents: number;
  peakCents: number;
  totalFeesCents: number;
  drawdownLatched: boolean;
  killSwitch: boolean;
  positions: Position[];
  events: PortfolioEvent[];
};
export type Proposal = {
  revision: number;
  ledgerStartedAt: string;
  order: OrderInput;
  grossCents: number;
  cashAfterCents: number;
  equityAfterCents: number;
};
export type PortfolioRead = { status: "ready"; portfolio: Portfolio } | { status: "empty" | "unavailable" | "invalid" };

const fail = (error: string): Outcome<never> => ({ ok: false, error });
const success = <T,>(value: T): Outcome<T> => ({ ok: true, value });
const integer = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= min && value <= max;
const timestamp = (value: unknown): value is string =>
  typeof value === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(value) && Number.isFinite(Date.parse(value));
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function parseCents(input: string): number | null {
  const match = /^(\d{1,10})(?:\.(\d{1,2}))?$/.exec(input.trim());
  if (!match) return null;
  const amount = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return integer(amount, 0, MAX_VALUE_CENTS) ? amount : null;
}
export const shareScale = 10_000;
function shareUnits(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  const units = Math.round(value * shareScale);
  return integer(units, 1, paperLimits.maxShares * shareScale) && units / shareScale === value ? units : null;
}
export function parseShares(input: string): number | null {
  const trimmed = input.trim();
  if (!/^(?:\d{1,7}(?:\.\d{1,4})?|\.\d{1,4})$/.test(trimmed)) return null;
  const quantity = Number(trimmed);
  return shareUnits(quantity) !== null ? quantity : null;
}
/** Convert fixed-point shares to integer USD cents; round half up at the cent boundary. */
export function shareValueCents(quantity: number, priceCents: number): number {
  const units = shareUnits(quantity);
  if (units === null || !integer(priceCents, 1, paperLimits.maxPriceCents)) return NaN;
  return Number((BigInt(units) * BigInt(priceCents) + BigInt(shareScale / 2)) / BigInt(shareScale));
}
const marketValue = (positions: Position[]) => positions.reduce((total, position) => total + shareValueCents(position.quantity, position.markCents), 0);
const equity = (portfolio: Pick<Portfolio, "positions" | "cashCents">) => portfolio.cashCents + marketValue(portfolio.positions);
const crossesDrawdown = (value: number, peak: number) => (peak - value) * 100 >= peak * paperLimits.drawdownPercent;

export function portfolioMetrics(portfolio: Portfolio) {
  const marketValueCents = marketValue(portfolio.positions);
  const equityCents = portfolio.cashCents + marketValueCents;
  const sectorTotals = new Map<string, number>();
  for (const position of portfolio.positions) sectorTotals.set(position.sector, (sectorTotals.get(position.sector) ?? 0) + shareValueCents(position.quantity, position.markCents));
  return {
    marketValueCents, equityCents,
    drawdownPercent: (portfolio.peakCents - equityCents) / portfolio.peakCents * 100,
    totalFeesCents: portfolio.totalFeesCents,
    sectorExposure: [...sectorTotals].map(([sector, valueCents]) => ({
      sector, valueCents, percent: equityCents > 0 ? valueCents / equityCents * 100 : 0,
    })).sort((a, b) => b.valueCents - a.valueCents || a.sector.localeCompare(b.sector)),
  };
}

export function createPortfolio(cashCents: number, at: string): Outcome<Portfolio> {
  if (!integer(cashCents, 1, paperLimits.maxInitialCashCents)) return fail("Enter positive virtual cash up to USD 1,000,000.");
  if (!timestamp(at)) return fail("Invalid ledger timestamp.");
  return success({
    cashCents, peakCents: cashCents, totalFeesCents: 0,
    drawdownLatched: false, killSwitch: false, positions: [],
    events: [{ kind: "start", at, cashCents, cashAfterCents: cashCents, equityAfterCents: cashCents }],
  });
}

function normalizeOrder(value: unknown): OrderInput | null {
  if (!record(value) || (value.side !== "buy" && value.side !== "sell") ||
      typeof value.symbol !== "string" || typeof value.sector !== "string" ||
      !paperSectors.some(sector => sector === value.sector) ||
      typeof value.quantity !== "number" || shareUnits(value.quantity) === null ||
      !integer(value.priceCents, 1, paperLimits.maxPriceCents) ||
      !integer(value.feeCents, 0, MAX_VALUE_CENTS)) return null;
  const symbol = normalizeSymbol(value.symbol);
  if (!symbol) return null;
  return { side: value.side, symbol, sector: value.sector, quantity: value.quantity, priceCents: value.priceCents, feeCents: value.feeCents };
}

type Projection = { order: OrderInput; grossCents: number; next: Portfolio };
function projectOrder(portfolio: Portfolio, input: unknown, markAt: string): Outcome<Projection> {
  if (portfolio.killSwitch) return fail("Kill switch active. All simulated orders are blocked.");
  if (portfolio.events.length >= MAX_EVENTS) return fail("Local audit ledger is full; no further orders are permitted.");
  const order = normalizeOrder(input);
  if (!order) return fail("Enter a valid symbol, sector, positive share quantity (up to 4 decimal places), USD price and nonnegative fee.");
  const { symbol, quantity, priceCents, feeCents, side, sector } = order;
  const held = portfolio.positions.find(position => position.symbol === symbol);
  if (held && sector !== held.sector) return fail("Sector must match the existing position while shares are held.");
  if (side === "sell" && (!held || shareUnits(quantity)! > shareUnits(held.quantity)!)) return fail("Cannot sell more shares than the portfolio holds.");
  if (side === "buy" && portfolio.drawdownLatched) return fail("The 15% drawdown circuit breaker has latched. New exposure is blocked.");

  const grossCents = shareValueCents(quantity, priceCents);
  if (!integer(grossCents, 1, MAX_VALUE_CENTS) || feeCents > grossCents) return fail("Trade value is out of range, or fee exceeds trade value.");
  const cashCents = portfolio.cashCents + (side === "buy" ? -grossCents : grossCents) - feeCents;
  if (!integer(cashCents, 0, MAX_VALUE_CENTS)) return fail("Insufficient virtual cash or balance exceeds simulation bounds.");

  // The user-supplied fill mark reprices all existing shares in that symbol.
  const preTradeValue = equity(portfolio) + (held ? shareValueCents(held.quantity, priceCents) - shareValueCents(held.quantity, held.markCents) : 0);
  if (!integer(preTradeValue, 0, MAX_VALUE_CENTS)) return fail("Repriced portfolio exceeds simulation bounds.");
  const remainingUnits = (held ? shareUnits(held.quantity)! : 0) + (side === "buy" ? shareUnits(quantity)! : -shareUnits(quantity)!);
  const remaining = remainingUnits / shareScale;
  if (remaining > paperLimits.maxShares) return fail("Position share count exceeds simulation bounds.");
  const positions = portfolio.positions.filter(position => position.symbol !== symbol);
  if (remaining) positions.push({ symbol, sector, quantity: remaining, markCents: priceCents, markedAt: markAt });
  positions.sort((a, b) => a.symbol.localeCompare(b.symbol));
  const equityAfterCents = equity({ cashCents, positions });
  const totalFeesCents = portfolio.totalFeesCents + feeCents;
  if (!integer(equityAfterCents, 0, MAX_VALUE_CENTS) || !integer(totalFeesCents, 0, MAX_VALUE_CENTS)) return fail("Projected portfolio exceeds simulation bounds.");
  const peakCents = Math.max(portfolio.peakCents, preTradeValue, equityAfterCents);
  const drawdownLatched = portfolio.drawdownLatched || crossesDrawdown(preTradeValue, portfolio.peakCents) || crossesDrawdown(equityAfterCents, peakCents);

  const next = { ...portfolio, cashCents, positions, peakCents, totalFeesCents, drawdownLatched };
  if (side === "buy") {
    if (drawdownLatched) return fail("The hypothetical fill would breach the 15% drawdown circuit breaker.");
    if (positions.some(position => shareValueCents(position.quantity, position.markCents) * 100 > equityAfterCents * paperLimits.positionPercent)) {
      return fail("Projected single-position exposure exceeds 15% of portfolio equity.");
    }
    if (portfolioMetrics(next).sectorExposure.some(item => item.valueCents * 100 > equityAfterCents * paperLimits.sectorPercent)) {
      return fail("Projected sector exposure exceeds 30% of portfolio equity.");
    }
  }
  return success({ order, grossCents, next });
}

export function proposeOrder(portfolio: Portfolio, input: OrderInput): Outcome<Proposal> {
  const result = projectOrder(portfolio, input, portfolio.events[portfolio.events.length - 1].at);
  if (!result.ok) return result;
  const { order, grossCents, next } = result.value;
  return success({
    revision: portfolio.events.length, ledgerStartedAt: portfolio.events[0].at, order, grossCents,
    cashAfterCents: next.cashCents, equityAfterCents: equity(next),
  });
}

export function approveOrder(portfolio: Portfolio, proposal: Proposal, at: string): Outcome<Portfolio> {
  // Even an already-reviewed proposal must pass all current controls again.
  if (portfolio.killSwitch) return fail("Kill switch active. All simulated orders are blocked.");
  if (!timestamp(at)) return fail("Invalid ledger timestamp.");
  if (proposal.revision !== portfolio.events.length || proposal.ledgerStartedAt !== portfolio.events[0].at) {
    return fail("Ledger changed after review. Create and review a new proposal.");
  }
  const result = projectOrder(portfolio, proposal.order, at);
  if (!result.ok) return result;
  const { order, next } = result.value;
  const event: PortfolioEvent = { kind: "fill", at, order, cashAfterCents: next.cashCents, equityAfterCents: equity(next) };
  if (event.cashAfterCents !== proposal.cashAfterCents || event.equityAfterCents !== proposal.equityAfterCents || result.value.grossCents !== proposal.grossCents) {
    return fail("Order terms changed after review. Create a new proposal.");
  }
  return success({ ...next, events: [...portfolio.events, event] });
}

export function updateMark(portfolio: Portfolio, symbol: string, priceCents: number, at: string): Outcome<Portfolio> {
  if (portfolio.events.length >= MAX_EVENTS) return fail("Local audit ledger is full.");
  if (!integer(priceCents, 1, paperLimits.maxPriceCents) || !timestamp(at)) return fail("Enter a positive hypothetical USD mark within simulation bounds.");
  const normalized = normalizeSymbol(symbol);
  if (!normalized || !portfolio.positions.some(position => position.symbol === normalized)) return fail("Select a currently held position.");
  const positions = portfolio.positions.map(position => position.symbol === normalized ? { ...position, markCents: priceCents, markedAt: at } : position);
  const value = equity({ positions, cashCents: portfolio.cashCents });
  if (!integer(value, 0, MAX_VALUE_CENTS)) return fail("Marked portfolio exceeds simulation bounds.");
  return success({
    ...portfolio, positions,
    peakCents: Math.max(portfolio.peakCents, value),
    drawdownLatched: portfolio.drawdownLatched || crossesDrawdown(value, portfolio.peakCents),
    events: [...portfolio.events, { kind: "mark", symbol: normalized, priceCents, at, cashAfterCents: portfolio.cashCents, equityAfterCents: value }],
  });
}

export function setKillSwitch(portfolio: Portfolio, enabled: boolean, at: string): Outcome<Portfolio> {
  if (portfolio.events.length >= MAX_EVENTS) return fail("Local audit ledger is full.");
  if (typeof enabled !== "boolean" || !timestamp(at)) return fail("Invalid risk control update.");
  if (enabled === portfolio.killSwitch) return fail("Kill switch already has this setting.");
  return success({ ...portfolio, killSwitch: enabled, events: [...portfolio.events, {
    kind: "kill", enabled, at, cashAfterCents: portfolio.cashCents, equityAfterCents: equity(portfolio),
  }] });
}

// Persist only the event log. Replay checks each historical action and recreates balances,
// concentration controls and the latched drawdown instead of trusting stored snapshots.
function replay(events: unknown): Portfolio | null {
  if (!Array.isArray(events) || events.length < 1 || events.length > MAX_EVENTS) return null;
  let portfolio: Portfolio | null = null;
  for (const event of events) {
    if (!record(event) || !timestamp(event.at)) return null;
    const { kind, at } = event;
    let outcome: Outcome<Portfolio>;
    if (!portfolio) {
      if (kind !== "start" || !integer(event.cashCents, 1, paperLimits.maxInitialCashCents)) return null;
      outcome = createPortfolio(event.cashCents, at);
    } else if (kind === "fill") {
      const order = normalizeOrder(event.order);
      if (!order) return null;
      const proposal = proposeOrder(portfolio, order);
      if (!proposal.ok) return null;
      outcome = approveOrder(portfolio, proposal.value, at);
    } else if (kind === "mark" && typeof event.symbol === "string" && typeof event.priceCents === "number") {
      outcome = updateMark(portfolio, event.symbol, event.priceCents, at);
    } else if (kind === "kill" && typeof event.enabled === "boolean") {
      outcome = setKillSwitch(portfolio, event.enabled, at);
    } else return null;
    if (!outcome.ok) return null;
    portfolio = outcome.value;
    const canonical = portfolio.events[portfolio.events.length - 1];
    if (canonical.cashAfterCents !== event.cashAfterCents || canonical.equityAfterCents !== event.equityAfterCents) return null;
  }
  return portfolio;
}

export function readPortfolio(storage?: StorageLike): PortfolioRead {
  let raw: string | null;
  try { raw = (storage ?? window.localStorage).getItem(portfolioStorageKey); }
  catch { return { status: "unavailable" }; }
  if (raw === null) return { status: "empty" };
  try {
    if (raw.length > 1_500_000) return { status: "invalid" };
    const saved: unknown = JSON.parse(raw);
    if (!record(saved) || saved.version !== 1) return { status: "invalid" };
    const portfolio = replay(saved.events);
    return portfolio ? { status: "ready", portfolio } : { status: "invalid" };
  } catch { return { status: "invalid" }; }
}

export function writePortfolio(portfolio: Portfolio, storage?: StorageLike): boolean {
  try {
    const target = storage ?? window.localStorage;
    const previous = readPortfolio(target);
    if (previous.status !== "empty" && previous.status !== "ready") return false;
    const canonical = replay(portfolio.events);
    if (!canonical || JSON.stringify(canonical) !== JSON.stringify(portfolio)) return false;
    if (previous.status === "ready" && JSON.stringify(previous.portfolio.events) !== JSON.stringify(portfolio.events.slice(0, previous.portfolio.events.length))) return false;
    target.setItem(portfolioStorageKey, JSON.stringify({ version: 1, events: portfolio.events }));
    return true;
  } catch { return false; }
}
