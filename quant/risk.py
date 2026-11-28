"""Independent, fail-closed pre-fill gate for offline simulated proposals."""
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from statistics import median
from .data import DataError, positive, validate_series

D = Decimal


def nonnegative(value):
    return isinstance(value, D) and value.is_finite() and value >= 0


@dataclass(frozen=True)
class RiskConfig:
    max_drawdown: Decimal = D(".15")
    max_position: Decimal = D(".20")
    max_sector: Decimal = D(".30")
    max_adv_fraction: Decimal = D(".005")
    min_adv: Decimal = D("100000")
    adv_sessions: int = 10
    max_signal_age_days: int = 4

    def __post_init__(self):
        for limit, ceiling in ((self.max_drawdown,D(".15")), (self.max_position,D(1)),
                               (self.max_sector,D(1)), (self.max_adv_fraction,D(1))):
            if not positive(limit) or limit > ceiling:
                raise ValueError(f"Risk fraction must be positive and <= {ceiling}")
        if not positive(self.min_adv):
            raise ValueError("Positive minimum dollar volume required")
        if type(self.adv_sessions) is not int or self.adv_sessions < 1:
            raise ValueError("Invalid liquidity window")
        if type(self.max_signal_age_days) is not int or not 1 <= self.max_signal_age_days <= 7:
            raise ValueError("Invalid signal calendar age")


@dataclass(frozen=True)
class Holding:
    symbol: str
    sector: str
    shares: int
    mark_price: Decimal


@dataclass(frozen=True)
class RiskState:
    equity: Decimal
    peak_equity: Decimal
    cash: Decimal
    holdings: tuple[Holding, ...]
    data_ok: bool | None
    connected: bool | None
    kill_switch: bool | None
    session_date: date
    expected_signal_date: date


@dataclass(frozen=True)
class Proposal:
    order_id: str
    symbol: str
    sector: str
    side: str
    shares: int
    signal_date: date
    execution_date: date
    fill_price: Decimal
    fee: Decimal
    reference_price: Decimal | None = None

    @property
    def notional(self):
        return self.fill_price * self.shares


@dataclass(frozen=True)
class Approval:
    """External caller's per-proposal decision; never generates orders or signatures."""
    proposal: Proposal
    confirmed: bool


@dataclass(frozen=True)
class RiskDecision:
    allowed: bool
    reasons: tuple[str, ...]


def assess(order: Proposal, state: RiskState, history, config: RiskConfig,
           approval: Approval | None = None) -> RiskDecision:
    """Validate provenance, state, authorization, exposures and trailing liquidity."""
    reasons = []
    if not isinstance(config,RiskConfig):
        return RiskDecision(False,("invalid_config",))
    if not isinstance(state,RiskState) or not isinstance(state.holdings,tuple):
        return RiskDecision(False,("invalid_state",))
    if not isinstance(order,Proposal):
        return RiskDecision(False,("invalid_proposal",))
    if not isinstance(approval,Approval) or approval.confirmed is not True or approval.proposal != order:
        reasons.append("human_approval_required")
    if state.data_ok is not True:
        reasons.append("data_quality")
    if state.connected is not True:
        reasons.append("connection_unavailable")
    if state.kill_switch is not False:
        reasons.append("kill_switch")
    if (not isinstance(order.order_id,str) or not order.order_id.strip()
            or not isinstance(order.symbol,str) or not order.symbol.startswith("DEMO_")
            or not isinstance(order.sector,str) or not order.sector.strip()
            or order.side not in ("BUY","SELL") or type(order.shares) is not int or order.shares <= 0
            or not positive(order.fill_price) or not nonnegative(order.fee)
            or not positive(order.reference_price)):
        return RiskDecision(False,tuple(reasons+["invalid_proposal"]))
    if (not positive(state.equity) or not positive(state.peak_equity)
            or not nonnegative(state.cash) or state.equity > state.peak_equity):
        return RiskDecision(False,tuple(reasons+["invalid_equity"]))
    holdings = {}
    for holding in state.holdings:
        if (not isinstance(holding,Holding)
                or not isinstance(holding.symbol,str) or not holding.symbol.startswith("DEMO_")
                or holding.symbol in holdings
                or not isinstance(holding.sector,str) or not holding.sector.strip()
                or type(holding.shares) is not int or holding.shares <= 0 or not positive(holding.mark_price)):
            return RiskDecision(False,tuple(reasons+["invalid_holdings"]))
        holdings[holding.symbol] = holding
    if state.cash + sum(h.shares*h.mark_price for h in state.holdings) != state.equity:
        return RiskDecision(False,tuple(reasons+["unreconciled_equity"]))
    if 1 - state.equity / state.peak_equity >= config.max_drawdown:
        reasons.append("max_drawdown")

    if not all(type(d) is date for d in (order.signal_date, order.execution_date,
                                         state.expected_signal_date,state.session_date)):
        return RiskDecision(False,tuple(reasons+["time_alignment"]))
    if (order.signal_date != state.expected_signal_date
            or order.execution_date != state.session_date
            or not order.signal_date < order.execution_date
            or (order.execution_date-order.signal_date).days > config.max_signal_age_days):
        reasons.append("time_alignment")

    try:
        validate_series(history)
    except (DataError, TypeError, AttributeError):
        reasons.append("invalid_history")
    else:
        if (history[-1].date != state.expected_signal_date
                or history[-1].date >= order.execution_date
                or history[0].symbol != order.symbol or history[0].sector != order.sector
                or len(history) < config.adv_sessions):
            reasons.append("stale_or_missing_history")
        else:
            adv = median([bar.close * bar.volume for bar in history[-config.adv_sessions:]])
            if adv < config.min_adv or order.notional > adv * config.max_adv_fraction:
                reasons.append("liquidity_limit")

    existing = holdings.get(order.symbol)
    if existing and existing.sector != order.sector:
        reasons.append("sector_mismatch")
    prior_shares = existing.shares if existing else 0
    ref = order.reference_price
    if existing and ref != existing.mark_price:
        reasons.append("mark_mismatch")
    new_shares = prior_shares + (order.shares if order.side == "BUY" else -order.shares)
    if new_shares < 0:
        reasons.append("short_position")
    projected_cash = state.cash - order.fee + (-order.notional if order.side == "BUY" else order.notional)
    if projected_cash < 0:
        reasons.append("insufficient_cash")
    projected = {s:(h.sector,h.shares*h.mark_price) for s,h in holdings.items() if s!=order.symbol}
    if new_shares > 0:
        projected[order.symbol] = (order.sector,new_shares * ref)
    post_equity = projected_cash + sum(v for _,v in projected.values())
    if post_equity <= 0 or 1 - post_equity / state.peak_equity >= config.max_drawdown:
        if "max_drawdown" not in reasons:
            reasons.append("post_fill_drawdown")
    if post_equity > 0:
        sector_totals = {}
        for sector,value in projected.values():
            if value/post_equity > config.max_position and "position_limit" not in reasons:
                reasons.append("position_limit")
            sector_totals[sector] = sector_totals.get(sector,D(0)) + value
        if any(v/post_equity > config.max_sector for v in sector_totals.values()):
            reasons.append("sector_limit")
    return RiskDecision(not reasons,tuple(reasons))
