"""Offline, chronological validation of a price-only trend/relative-strength rule.

This does not validate the website's five-factor composite or propose any
order. All executions and comparator positions are simulated in memory.
"""
from __future__ import annotations

import argparse
from collections import Counter
from dataclasses import asdict, dataclass, field
from datetime import date
from decimal import Decimal as D
import json
from statistics import median, pstdev

from .history import HistoricalBar, HistoryData, HistoryError, import_history
from .walk_forward import CostAssumptions, EvaluationError, Fill, Metrics


class TechnicalValidationError(EvaluationError):
    """Invalid or incomplete price-only research inputs."""


@dataclass(frozen=True)
class TechnicalConfig:
    train_sessions: int = 252
    test_sessions: int = 63
    min_folds: int = 3
    min_filled_sides: int = 6
    thresholds: tuple[D, ...] = (D(0), D(".02"), D(".05"))
    signal_fast: int = 20
    signal_slow: int = 50
    relative_lookback: int = 63
    initial_equity: D = D(10000)
    target_fraction: D = D(".10")
    max_entry_fraction: D = D(".20")
    max_drawdown: D = D(".15")
    liquidity_window: int = 10
    min_adv: D = D(100_000)
    max_adv_fraction: D = D(".005")
    costs: CostAssumptions = CostAssumptions()


# Versioned, deliberately fixed research protocol, not a tunable production rule.
CONFIG = TechnicalConfig()
MAX_SESSIONS = 6000


@dataclass(frozen=True)
class Signal:
    date: date
    close: D
    sma20: D
    sma50: D
    relative_return_63: D

    def risk_on(self, threshold: D | None) -> bool:
        return (threshold is not None and self.close > self.sma50
                and self.sma20 > self.sma50 and self.relative_return_63 >= threshold)


@dataclass(frozen=True)
class ThresholdResult:
    threshold: D
    train_return: D
    train_drawdown: D
    train_fills: int
    eligible: bool


@dataclass(frozen=True)
class ValidationFold:
    train_start: date
    train_end: date
    test_start: date
    test_end: date
    train_sessions: int
    scored_train_sessions: int
    test_sessions: int
    candidates: tuple[ThresholdResult, ...]
    selected_threshold: D | None
    test_return: D
    asset_buy_hold_return: D
    spy_buy_hold_return: D
    test_fills: int
    beats_both: bool


@dataclass(frozen=True)
class ValidationPoint:
    date: date
    equity: D
    asset_buy_hold_equity: D
    spy_buy_hold_equity: D


@dataclass(frozen=True)
class TechnicalValidation:
    schema_version: int
    report_type: str
    status: str
    phase2_composite_score_validated: bool
    live_execution: bool
    asset: str
    benchmark: str
    provenance: object
    universe: object
    config: TechnicalConfig
    folds: tuple[ValidationFold, ...]
    strategy: Metrics
    asset_buy_hold: Metrics
    spy_buy_hold: Metrics
    equity_curve: tuple[ValidationPoint, ...]
    fills: tuple[Fill, ...]
    baseline_fill_order: tuple[str, str]
    baseline_fills: tuple[Fill, Fill]
    commissions: D
    spread_cost: D
    slippage_cost: D
    turnover: D
    rejected_fills: tuple[tuple[str, int], ...]
    halted_on: date | None
    ending_open_shares: int
    unused_tail_sessions: int
    folds_beating_both: int
    mechanical_pass: bool
    research_qualified: bool
    rejection_reasons: tuple[str, ...]
    limitations: tuple[str, ...]


def signal_components(asset: tuple[HistoricalBar, ...], bench: tuple[HistoricalBar, ...], i: int) -> Signal:
    """Decision at prior completed close, executed no earlier than observation i's open."""
    if type(i) is not int or i < CONFIG.relative_lookback + 1 or i > min(len(asset), len(bench)):
        raise TechnicalValidationError("Insufficient completed observations for a price signal.")
    prior = i - 1
    sma20 = sum(b.close for b in asset[i-CONFIG.signal_fast:i]) / D(CONFIG.signal_fast)
    sma50 = sum(b.close for b in asset[i-CONFIG.signal_slow:i]) / D(CONFIG.signal_slow)
    lookback = prior - CONFIG.relative_lookback
    relative = (asset[prior].close / asset[lookback].close
                - bench[prior].close / bench[lookback].close)
    return Signal(asset[prior].date, asset[prior].close, sma20, sma50, relative)


def _validate_data(data: HistoryData) -> None:
    if not isinstance(data, HistoryData) or data.provenance.user_attested_authorized is not True:
        raise TechnicalValidationError("Use a validated authorized daily OHLCV CSV.")
    if data.benchmark != "SPY" or data.asset == "SPY":
        raise TechnicalValidationError("Choose one distinct research asset and the fixed SPY benchmark.")
    asset, bench = data.asset_bars, data.benchmark_bars
    cfg = CONFIG
    minimum = cfg.train_sessions + cfg.test_sessions * cfg.min_folds
    if len(asset) != len(bench) or not minimum <= len(asset) <= MAX_SESSIONS:
        raise TechnicalValidationError(f"Provide {minimum} to {MAX_SESSIONS} matched daily observations.")
    if data.provenance.status not in ("synthetic", "historical_import_unverified") or (
        data.provenance.adjustment_method != ("split_adjusted_ohlcv" if data.provenance.status == "historical_import_unverified"
                                              else "synthetic_no_corporate_actions")
    ) or data.provenance.currency != "USD":
        raise TechnicalValidationError("Only split-adjusted USD historical inputs or explicitly identified fixtures are supported.")
    dates = tuple(b.date for b in asset)
    if (dates != tuple(b.date for b in bench) or data.provenance.session_count != len(dates)
        or data.provenance.first_session != dates[0] or data.provenance.as_of != dates[-1]
        or any(d.weekday() >= 5 for d in dates)
        or any(not 1 <= (b-a).days <= 7 for a,b in zip(dates, dates[1:]))):
        raise TechnicalValidationError("Missing, duplicate, mismatched, or out-of-order observations.")
    for bars, symbol in ((asset, data.asset), (bench, data.benchmark)):
        for bar in bars:
            if (bar.symbol != symbol
                or any(not isinstance(p,D) or not p.is_finite() or p<=0
                       for p in (bar.open,bar.high,bar.low,bar.close))
                or not bar.low<=min(bar.open,bar.close)<=max(bar.open,bar.close)<=bar.high
                or type(bar.volume) is not int or bar.volume<=0):
                raise TechnicalValidationError("Invalid price or volume observation.")


@dataclass
class _Ledger:
    cash: D = CONFIG.initial_equity
    peak: D = CONFIG.initial_equity
    equity: D = CONFIG.initial_equity
    shares: int = 0
    drawdown: D = D(0)
    halted_on: date | None = None
    fills: list[Fill] = field(default_factory=list)
    rejected: Counter = field(default_factory=Counter)

    def mark(self, price: D, day: date, *, pause: bool) -> D:
        equity = self.cash + self.shares * price
        self.peak = max(equity, self.peak)
        self.drawdown = max(self.drawdown, 1-equity/self.peak)
        if pause and self.halted_on is None and self.drawdown >= CONFIG.max_drawdown:
            self.halted_on = day
        self.equity = equity
        return equity


def _fill(ledger: _Ledger, bars, i: int, side: str, quantity: int, *, pause: bool) -> bool:
    """Prior close determines quantity; next open prices and costs determine admissibility."""
    if quantity <= 0:
        ledger.rejected["unaffordable_whole_share"] += 1
        return False
    cfg = CONFIG
    bar, previous = bars[i], bars[i-1]
    impact = cfg.costs.half_spread + cfg.costs.slippage
    fill_price = bar.open * (1 + impact if side=="BUY" else 1-impact)
    gross = quantity * fill_price
    commission = gross * cfg.costs.commission
    cash = ledger.cash - commission + (-gross if side=="BUY" else gross)
    shares = ledger.shares + (quantity if side=="BUY" else -quantity)
    projected = cash + shares*bar.open
    trailing = bars[i-cfg.liquidity_window:i]
    adv = median([b.close*b.volume for b in trailing]) if trailing else D(0)
    reason = None
    if side=="BUY" and pause and ledger.halted_on is not None:
        reason = "drawdown_halt"
    elif len(trailing)!=cfg.liquidity_window or adv<cfg.min_adv or gross>adv*cfg.max_adv_fraction:
        reason = "liquidity"
    elif cash<0 or shares<0 or projected<=0:
        reason = "cash_or_position"
    elif side=="BUY" and pause and 1-projected/ledger.peak>=cfg.max_drawdown:
        reason = "projected_drawdown"
    elif side=="BUY" and shares*bar.open/projected>cfg.max_entry_fraction:
        reason = "entry_position_limit"
    if reason:
        ledger.rejected[reason] += 1
        return False
    ledger.cash, ledger.shares = cash, shares
    ledger.fills.append(Fill(previous.date,bar.date,side,quantity,bar.open,fill_price,commission,
                             quantity*bar.open*cfg.costs.half_spread,
                             quantity*bar.open*cfg.costs.slippage))
    ledger.mark(bar.open, bar.date, pause=pause)
    return True


def _strategy_step(ledger: _Ledger, asset, bench, i: int, threshold: D | None) -> D:
    # A same-opening gap may block intended buys; an exit triggered by a new
    # halt is attempted no earlier than the following observed session's open.
    prior_halt = ledger.halted_on is not None
    prior_equity = ledger.equity
    signal = signal_components(asset, bench, i)
    risk_on = signal.risk_on(threshold) and not prior_halt
    bar = asset[i]
    ledger.mark(bar.open, bar.date, pause=True)
    if risk_on and not ledger.shares:
        quantity = int(prior_equity * CONFIG.target_fraction / signal.close)
        _fill(ledger, asset, i, "BUY", quantity, pause=True)
    elif not risk_on and ledger.shares:
        _fill(ledger, asset, i, "SELL", ledger.shares, pause=True)
    return ledger.mark(bar.close, bar.date, pause=True)


def _baseline_step(ledger: _Ledger, bars, i: int, *, enter: bool) -> D:
    """Same initial capital, target sizing and buy costs, then hold with no further decisions."""
    bar = bars[i]
    ledger.mark(bar.open, bar.date, pause=False)
    if enter:
        quantity = int(CONFIG.initial_equity*CONFIG.target_fraction/bars[i-1].close)
        if not _fill(ledger, bars, i, "BUY", quantity, pause=False):
            raise TechnicalValidationError("Like-budget buy-and-hold comparison could not enter under the same sizing, cost and liquidity assumptions.")
    return ledger.mark(bar.close, bar.date, pause=False)


def _training_result(asset, bench, first: int, stop: int, threshold: D) -> ThresholdResult:
    ledger = _Ledger()
    # The 64-observation warmup belongs entirely to the current rolling training window.
    for i in range(first + CONFIG.relative_lookback + 1, stop):
        _strategy_step(ledger, asset, bench, i, threshold)
    train_return = ledger.equity/CONFIG.initial_equity-1
    eligible = (train_return>0 and bool(ledger.fills)
                and ledger.halted_on is None and ledger.drawdown<CONFIG.max_drawdown)
    return ThresholdResult(threshold,train_return,ledger.drawdown,len(ledger.fills),eligible)


def _metrics(series: list[D], dates: list[date], drawdown: D) -> Metrics:
    initial = CONFIG.initial_equity
    daily = [b/a-1 for a,b in zip([initial,*series[:-1]],series)]
    vol = pstdev(daily)
    annual_vol = vol*D(252).sqrt()
    sharpe = (sum(daily)/D(len(daily)))/vol*D(252).sqrt() if vol else None
    elapsed = D((dates[-1]-dates[0]).days+1)
    ending = series[-1]
    return Metrics(initial,ending,ending/initial-1,
                   (ending/initial)**(D("365.25")/elapsed)-1,
                   annual_vol,sharpe,drawdown)


def evaluate_technical_strategy(data: HistoryData) -> TechnicalValidation:
    """Freeze a threshold on prior training results; continue one OOS ledger across test folds."""
    _validate_data(data)
    cfg = CONFIG
    asset, bench = data.asset_bars, data.benchmark_bars
    strategy, asset_hold, spy_hold = _Ledger(), _Ledger(), _Ledger()
    folds, curve = [], []
    for start in range(cfg.train_sessions,len(asset)-cfg.test_sessions+1,cfg.test_sessions):
        first = start-cfg.train_sessions
        candidates = tuple(_training_result(asset,bench,first,start,t) for t in cfg.thresholds)
        eligible = [c for c in candidates if c.eligible]
        # Deterministic tie break: better training return, lower drawdown, stricter threshold.
        selected = max(eligible,key=lambda c:(c.train_return,-c.train_drawdown,c.threshold)).threshold if eligible else None
        prior_strategy, prior_asset, prior_spy = strategy.equity,asset_hold.equity,spy_hold.equity
        prior_fills = len(strategy.fills)
        for i in range(start,start+cfg.test_sessions):
            strategy_equity = _strategy_step(strategy,asset,bench,i,selected)
            asset_equity = _baseline_step(asset_hold,asset,i,enter=(i==cfg.train_sessions))
            spy_equity = _baseline_step(spy_hold,bench,i,enter=(i==cfg.train_sessions))
            curve.append(ValidationPoint(asset[i].date,strategy_equity,asset_equity,spy_equity))
        strategy_return = strategy.equity/prior_strategy-1
        asset_return, spy_return = asset_hold.equity/prior_asset-1,spy_hold.equity/prior_spy-1
        folds.append(ValidationFold(asset[first].date,asset[start-1].date,asset[start].date,
                                  asset[start+cfg.test_sessions-1].date,cfg.train_sessions,
                                  cfg.train_sessions-(cfg.relative_lookback+1),cfg.test_sessions,
                                  candidates,selected,strategy_return,asset_return,spy_return,
                                  len(strategy.fills)-prior_fills,strategy_return>max(asset_return,spy_return)))
    dates = [p.date for p in curve]
    strategy_metrics = _metrics([p.equity for p in curve],dates,strategy.drawdown)
    asset_metrics = _metrics([p.asset_buy_hold_equity for p in curve],dates,asset_hold.drawdown)
    spy_metrics = _metrics([p.spy_buy_hold_equity for p in curve],dates,spy_hold.drawdown)
    won = sum(f.beats_both for f in folds)
    mechanical = []
    if len(strategy.fills)<cfg.min_filled_sides:
        mechanical.append("insufficient_filled_sides")
    if strategy.halted_on is not None or strategy.drawdown>=cfg.max_drawdown:
        mechanical.append("drawdown_threshold_breached")
    if strategy_metrics.total_return<=0:
        mechanical.append("nonpositive_oos_return")
    if strategy_metrics.sharpe is None or strategy_metrics.sharpe<=0:
        mechanical.append("nonpositive_or_undefined_oos_sharpe")
    if strategy_metrics.total_return<=asset_metrics.total_return:
        mechanical.append("did_not_outperform_asset_buy_hold")
    if strategy_metrics.total_return<=spy_metrics.total_return:
        mechanical.append("did_not_outperform_spy_buy_hold")
    if won*2<=len(folds):
        mechanical.append("did_not_beat_both_in_majority_of_folds")
    evidence = ["synthetic_input" if data.provenance.status=="synthetic" else "historical_source_not_independently_verified",
                "point_in_time_universe_not_verified", "composite_score_not_validated"]
    avg_equity = sum(p.equity for p in curve)/D(len(curve))
    turnover = sum((f.fill_price*f.shares for f in strategy.fills),D(0))/avg_equity
    return TechnicalValidation(
        1,"technical_price_signal_validation",data.provenance.status,False,False,
        data.asset,data.benchmark,data.provenance,data.universe,cfg,tuple(folds),
        strategy_metrics,asset_metrics,spy_metrics,tuple(curve),tuple(strategy.fills),
        (data.asset,"SPY"),(asset_hold.fills[0],spy_hold.fills[0]),
        sum((f.commission for f in strategy.fills),D(0)),
        sum((f.spread_cost for f in strategy.fills),D(0)),
        sum((f.slippage_cost for f in strategy.fills),D(0)),
        turnover,tuple(sorted(strategy.rejected.items())),strategy.halted_on,strategy.shares,
        len(asset)-cfg.train_sessions-len(curve),won,not mechanical,False,tuple(mechanical+evidence),
        (
            "Only a price-only signal is tested. Historical point-in-time fundamentals, SEC filings, news, catalysts and the website's composite score are not validated.",
            "Matched observed dates and declared adjustment are required; exchange-calendar completeness, provider accuracy and split treatment are not independently verified.",
            "A chosen surviving company and SPY cannot establish a historically complete investable universe; delisted securities and historical eligibility may be absent.",
            "Preset thresholds are selected on the preceding rolling training window only; repeated experiments, choice of symbol and initial rule design can still create selection bias.",
            "Equal starting USD budget and 10% initial target allocation policy; whole shares and opening gaps may cause different actual weights. Buy-and-hold comparators keep their shares and cash, do not reset each fold, and have no active drawdown exit.",
            "Trade prices use next observed open with fixed spread, slippage and commissions. Liquidity uses trailing median dollar volume; no actual executable quote or intraday path is known.",
            "The 15% drawdown pause blocks new buys and permits attempted reducing exits. Open/close marking omits possible intraday losses; exits can fail, and the threshold cannot guarantee maximum loss.",
            "Price-return comparisons omit dividends, interest on cash, taxes and foreign-exchange costs. No final hypothetical liquidation costs are included.",
            "Sharpe uses zero risk-free rate; CAGR annualizes from the calendar span and volatility from 252 observations per year.",
            "Synthetic fixture runs are tests of calculation behavior, not market evidence. Historical imports remain unverified, and no result is research-qualified or executable.",
        ),
    )


def technical_report_dict(result: TechnicalValidation) -> dict:
    if not isinstance(result, TechnicalValidation):
        raise TechnicalValidationError("A technical validation result is required.")
    return json.loads(json.dumps(asdict(result),default=str))


def main() -> None:
    parser = argparse.ArgumentParser(description="Offline price-only strategy validation; no order execution.")
    parser.add_argument("csv",help="Local authorized CSV of daily OHLCV for the selected asset and SPY.")
    parser.add_argument("--asset",required=True)
    parser.add_argument("--source",required=True,help="Exact authorized historical source or explicit fixture identifier.")
    parser.add_argument("--retrieved-at",required=True,help="Actual retrieval ISO timestamp with time zone.")
    parser.add_argument("--kind",choices=("historical","synthetic"),default="historical")
    parser.add_argument("--authorized",action="store_true",help="Attest authorized use and correct split-adjusted USD OHLCV metadata.")
    parser.add_argument("--confirm-research-only",action="store_true",help="Confirm in-memory research simulation only.")
    parser.add_argument("--membership",help="Optional, unverified local point-in-time eligibility evidence CSV.")
    args = parser.parse_args()
    if not args.authorized or not args.confirm_research_only:
        parser.error("Both explicit authorization and research-only confirmation are required.")
    try:
        data = import_history(args.csv,asset=args.asset,benchmark="SPY",source=args.source,
                              retrieved_at=args.retrieved_at,kind=args.kind,authorized=args.authorized,
                              adjustment_method="split_adjusted_ohlcv" if args.kind=="historical" else "synthetic_no_corporate_actions",
                              membership_file=args.membership)
        print(json.dumps(technical_report_dict(evaluate_technical_strategy(data)),indent=2))
    except (HistoryError,TechnicalValidationError,ArithmeticError) as error:
        parser.error(str(error))


if __name__=="__main__":
    main()
