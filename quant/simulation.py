"""Deterministic, in-memory, synthetic-only end-of-day research simulation."""
from collections import Counter
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from statistics import pstdev
from .data import validate_dataset
from .regime import classify, Regime
from .risk import (RiskConfig, RiskState, Holding, Proposal, Approval, assess,
                   nonnegative)

D = Decimal
DATA_LABEL = "SYNTHETIC DEMO ONLY"


@dataclass(frozen=True)
class CostModel:
    slippage: Decimal = D(".001")    # 10 basis points, each side
    commission: Decimal = D(".0005") # 5 basis points, each side

    def __post_init__(self):
        if not all(nonnegative(v) and v < 1 for v in (self.slippage,self.commission)):
            raise ValueError("Costs must be nonnegative fractions below one")


@dataclass(frozen=True)
class Fill:
    proposal: Proposal
    slippage_cost: Decimal


@dataclass(frozen=True)
class Point:
    date: date
    equity: Decimal
    regime: Regime


@dataclass(frozen=True)
class BacktestResult:
    data_label: str
    initial_equity: Decimal
    ending_equity: Decimal
    total_return: Decimal
    benchmark_return: Decimal
    max_drawdown: Decimal
    daily_volatility: Decimal
    fills: tuple[Fill,...]
    total_fees: Decimal
    total_slippage: Decimal
    rejected_proposals: int
    rejection_reasons: tuple[tuple[str,int],...]
    halted_on: date | None
    equity_curve: tuple[Point,...]
    ending_positions: tuple[tuple[str,int],...]


def run_backtest(data, *, approve_demo=False, risk_config=RiskConfig(),
                 costs=CostModel(), initial=D("10000"),
                 benchmark="DEMO_MARKET") -> BacktestResult:
    """Only synthetic data permitted; approvals authorize hypothetical fills only.

    Signal and size use previous close. Fill at next session open plus slippage.
    Portfolio drawdown checked at each open, after each fill and at each close.
    An inclusive breach latches a pause; holdings remain marked, not liquidated.
    """
    validate_dataset(data, benchmark)
    if not nonnegative(initial) or initial == 0:
        raise ValueError("Positive initial hypothetical USD equity required")
    if type(approve_demo) is not bool:
        raise ValueError("Explicit synthetic approval flag must be boolean")
    symbols = sorted(s for s in data if s != benchmark)
    market = data[benchmark]
    cash = initial
    positions: dict[str,int] = {}
    peak = initial
    max_dd = D(0)
    halted = None
    fills = []
    rejects = 0
    reasons: Counter[str] = Counter()
    curve = []

    def marks(i, field):
        return tuple(Holding(s,data[s][i].sector,positions[s],getattr(data[s][i],field))
                     for s in symbols if positions.get(s,0)>0)

    def update_mark(holdings, day):
        nonlocal peak, max_dd, halted
        equity = cash + sum(h.shares*h.mark_price for h in holdings)
        peak = max(peak,equity)
        dd = 1 - equity / peak
        max_dd = max(max_dd,dd)
        if halted is None and dd >= risk_config.max_drawdown:
            halted = day
        return equity

    for i, bar in enumerate(market):
        signal = classify(market[:i])
        mark = marks(i,"open")
        equity = update_mark(mark,bar.date)
        if i:
            prev_equity = curve[-1].equity
            for s in symbols:
                historical = data[s][:i]
                previous = historical[-1]
                open_price = data[s][i].open
                shares = positions.get(s,0)
                # Fixed 10% previous-close target only when initiating; no rebalance.
                if signal.regime == Regime.RISK_ON and shares == 0:
                    side = "BUY"
                    qty = int(prev_equity * D(".10") / previous.close)
                elif signal.regime != Regime.RISK_ON and shares > 0:
                    side = "SELL"
                    qty = shares
                else:
                    continue
                if not qty:
                    continue
                price = open_price * (1+costs.slippage if side=="BUY" else 1-costs.slippage)
                fee = price * qty * costs.commission
                order = Proposal(f"{bar.date}/{s}/{side}",s,previous.sector,side,qty,
                                 previous.date,bar.date,price,fee,open_price)
                state = RiskState(equity,peak,cash,mark,True,True,halted is not None,
                                  bar.date,market[i-1].date)
                # Deliberate simulation-only opt-in; no standing approval for real orders.
                approval = Approval(order,True) if approve_demo else None
                decision = assess(order,state,historical,risk_config,approval)
                if not decision.allowed:
                    rejects += 1
                    reasons.update(decision.reasons)
                    continue
                if side=="BUY":
                    cash -= order.notional + order.fee
                    positions[s] = shares + qty
                else:
                    cash += order.notional - order.fee
                    positions.pop(s)
                fills.append(Fill(order,abs(price-open_price)*qty))
                mark = marks(i,"open")
                equity = update_mark(mark,bar.date)
        closing = update_mark(marks(i,"close"),bar.date)
        curve.append(Point(bar.date,closing,signal.regime))

    ending = curve[-1].equity
    daily_returns = [curve[i].equity/curve[i-1].equity-1 for i in range(1,len(curve))]
    return BacktestResult(DATA_LABEL,initial,ending,ending/initial-1,
                          market[-1].close/market[0].close-1,max_dd,
                          pstdev(daily_returns) if len(daily_returns)>1 else D(0),
                          tuple(fills),sum((f.proposal.fee for f in fills),D(0)),
                          sum((f.slippage_cost for f in fills),D(0)),rejects,
                          tuple(sorted(reasons.items())),halted,tuple(curve),
                          tuple(sorted(positions.items())))
