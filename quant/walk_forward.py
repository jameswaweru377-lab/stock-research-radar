"""Chronological, offline long-only research; simulated fills only.

This module deliberately does not call the synthetic-only proposal gate or
create executable orders. It models a cash/asset ledger with explicit limits.
"""
from collections import Counter
from dataclasses import dataclass, field
from datetime import date
from decimal import Decimal
from statistics import median, pstdev
from .history import HistoryData

D=Decimal


class EvaluationError(ValueError):
    """Insufficient or inadmissible evaluation inputs."""


def _fraction(value, ceiling, *, allow_zero=True):
    return (isinstance(value,D) and value.is_finite()
            and (value>=0 if allow_zero else value>0) and value<=ceiling)


@dataclass(frozen=True)
class CostAssumptions:
    half_spread: D=D(".0005")
    slippage: D=D(".001")
    commission: D=D(".0005")

    def __post_init__(self):
        if not all(_fraction(x,D(".10")) for x in (self.half_spread,self.slippage,self.commission)):
            raise ValueError("Each cost fraction must be between 0 and .10")


@dataclass(frozen=True)
class EvaluationConfig:
    train_sessions: int=252
    test_sessions: int=63
    candidates: tuple[tuple[int,int],...]=((10,50),(20,100),(50,200))
    min_folds: int=3
    min_trades: int=6
    costs: CostAssumptions=CostAssumptions()
    initial_equity: D=D("10000")
    max_drawdown: D=D(".15")
    target_fraction: D=D(".10")
    max_position: D=D(".20")
    min_adv: D=D("100000")
    max_adv_fraction: D=D(".005")

    def __post_init__(self):
        if (not isinstance(self.candidates,tuple) or not 1<=len(self.candidates)<=12
                or any(not isinstance(p,tuple) or len(p)!=2
                       or any(type(x) is not int for x in p)
                       or not 1<=p[0]<p[1] for p in self.candidates)
                or len(set(self.candidates))!=len(self.candidates)):
            raise ValueError("Use 1-12 distinct positive fast/slow pairs with fast < slow")
        if any(type(x) is not int or x<1 for x in (self.train_sessions,self.test_sessions,
                                                    self.min_folds,self.min_trades)):
            raise ValueError("Positive whole-number windows and minimum counts required")
        if self.train_sessions<=max(10,max(p[1] for p in self.candidates))+1:
            raise ValueError("Training window must include common warm-up and two evaluation sessions")
        if not isinstance(self.costs,CostAssumptions):
            raise ValueError("Explicit costs required")
        if not _fraction(self.max_drawdown,D(".15"),allow_zero=False):
            raise ValueError("Drawdown pause must be > 0 and <= 15%")
        if (not _fraction(self.max_position,D(1),allow_zero=False)
                or not _fraction(self.target_fraction,self.max_position,allow_zero=False)
                or not _fraction(self.max_adv_fraction,D(1),allow_zero=False)
                or not all(isinstance(x,D) and x.is_finite() and x>0
                           for x in (self.initial_equity,self.min_adv))):
            raise ValueError("Invalid research budget, position or liquidity assumptions")


@dataclass(frozen=True)
class Fill:
    signal_date: date
    execution_date: date
    side: str
    shares: int
    reference_price: D
    fill_price: D
    commission: D
    spread_cost: D
    slippage_cost: D


@dataclass(frozen=True)
class EquityPoint:
    date: date
    equity: D
    benchmark_equity: D


@dataclass(frozen=True)
class Metrics:
    initial_equity: D
    ending_equity: D
    total_return: D
    cagr: D
    annualized_volatility: D | None
    sharpe: D | None
    max_drawdown: D


@dataclass(frozen=True)
class CandidateResult:
    fast: int
    slow: int
    train_return: D
    train_drawdown: D
    breached: bool


@dataclass(frozen=True)
class Fold:
    train_start: date
    train_end: date
    test_start: date
    test_end: date
    train_sessions: int
    test_sessions: int
    candidates: tuple[CandidateResult,...]
    selected: tuple[int,int] | None
    test_return: D
    test_fills: int


@dataclass(frozen=True)
class Evaluation:
    status: str
    asset: str
    benchmark: str
    provenance: object
    universe: object
    config: EvaluationConfig
    folds: tuple[Fold,...]
    strategy: Metrics
    benchmark_metrics: Metrics
    equity_curve: tuple[EquityPoint,...]
    fills: tuple[Fill,...]
    commissions: D
    spread_cost: D
    slippage_cost: D
    turnover: D
    rejected_fills: tuple[tuple[str,int],...]
    halted_on: date | None
    ending_open_shares: int
    unused_tail_sessions: int
    rejection_reasons: tuple[str,...]
    mechanical_pass: bool
    research_qualified: bool
    limitations: tuple[str,...]


@dataclass
class _Ledger:
    cash: D
    peak: D
    shares: int=0
    max_dd: D=D(0)
    halted_on: date | None=None
    fills: list=field(default_factory=list)
    rejected: Counter=field(default_factory=Counter)
    last_equity: D=D(0)

    def mark(self, price, day, threshold):
        equity=self.cash+self.shares*price
        self.peak=max(equity,self.peak)
        dd=1-equity/self.peak
        self.max_dd=max(dd,self.max_dd)
        if self.halted_on is None and dd>=threshold:
            self.halted_on=day
        return equity


def _step(ledger, bars, i, pair, cfg):
    bar=bars[i]
    previous=bars[i-1]
    prior_equity=ledger.last_equity
    # An open gap can block new buys immediately; any new reduction decision
    # from that event is acted on at the following session's open.
    prior_halt=ledger.halted_on is not None
    ledger.mark(bar.open,bar.date,cfg.max_drawdown)
    risk_on=False
    if pair is not None and not prior_halt:
        fast,slow=pair
        if i>=slow:
            risk_on=sum(b.close for b in bars[i-fast:i])/D(fast)>sum(
                b.close for b in bars[i-slow:i])/D(slow)
    side=None
    qty=0
    if risk_on and not ledger.shares:
        side="BUY"
        qty=int(prior_equity*cfg.target_fraction/previous.close)
    elif not risk_on and ledger.shares:
        side="SELL"
        qty=ledger.shares
    if side is not None and qty:
        cost=cfg.costs
        impact=cost.half_spread+cost.slippage
        price=bar.open*(1+impact if side=="BUY" else 1-impact)
        gross=price*qty
        fee=gross*cost.commission
        new_cash=ledger.cash-fee+(-gross if side=="BUY" else gross)
        new_shares=ledger.shares+(qty if side=="BUY" else -qty)
        post_equity=new_cash+new_shares*bar.open
        trailing=bars[max(0,i-10):i]
        adv=median(b.close*b.volume for b in trailing)
        reason=None
        if ledger.halted_on is not None and side=="BUY":
            reason="drawdown_halt"
        elif len(trailing)<10 or adv<cfg.min_adv or gross>adv*cfg.max_adv_fraction:
            reason="liquidity"
        elif new_cash<0 or new_shares<0:
            reason="cash_or_position"
        elif post_equity<=0:
            reason="invalid_projected_equity"
        elif side=="BUY" and 1-post_equity/ledger.peak>=cfg.max_drawdown:
            reason="projected_drawdown"
        elif side=="BUY" and new_shares*bar.open/post_equity>cfg.max_position:
            reason="position_limit"
        if reason:
            ledger.rejected[reason]+=1
        else:
            ledger.cash,ledger.shares=new_cash,new_shares
            ledger.fills.append(Fill(previous.date,bar.date,side,qty,bar.open,price,fee,
                                     bar.open*qty*cost.half_spread,bar.open*qty*cost.slippage))
            ledger.mark(bar.open,bar.date,cfg.max_drawdown)
    ledger.last_equity=ledger.mark(bar.close,bar.date,cfg.max_drawdown)
    return ledger.last_equity


def _training_candidate(bars, start, end, pair, cfg):
    ledger=_Ledger(cfg.initial_equity,cfg.initial_equity,last_equity=cfg.initial_equity)
    for i in range(start,end):
        _step(ledger,bars,i,pair,cfg)
    return CandidateResult(*pair,ledger.last_equity/cfg.initial_equity-1,
                           ledger.max_dd,ledger.halted_on is not None)


def _metrics(initial, equities, dates, max_dd):
    daily=[b/a-1 for a,b in zip([initial,*equities[:-1]],equities)]
    ending=equities[-1]
    elapsed=D((dates[-1]-dates[0]).days+1)
    annual_vol=None
    sharpe=None
    if len(daily)>=2:
        vol=pstdev(daily)
        annual_vol=vol*D(252).sqrt()
        if vol:
            sharpe=(sum(daily)/D(len(daily)))/vol*D(252).sqrt()
    return Metrics(initial,ending,ending/initial-1,
                   (ending/initial)**(D("365.25")/elapsed)-1,
                   annual_vol,sharpe,max_dd)


def evaluate(data: HistoryData,cfg=EvaluationConfig()) -> Evaluation:
    if not isinstance(data,HistoryData) or data.provenance.user_attested_authorized is not True:
        raise EvaluationError("Validated authorized CSV input required")
    if not isinstance(cfg,EvaluationConfig):
        raise EvaluationError("Validated evaluation configuration required")
    bars,bench=data.asset_bars,data.benchmark_bars
    n=len(bars)
    if n<cfg.train_sessions+cfg.test_sessions:
        raise EvaluationError("Insufficient observations for a complete training and holdout fold")
    common_warmup=max(10,max(p[1] for p in cfg.candidates))
    ledger=_Ledger(cfg.initial_equity,cfg.initial_equity,last_equity=cfg.initial_equity)
    folds=[]
    curve=[]
    benchmark_peak=cfg.initial_equity
    benchmark_dd=D(0)
    benchmark_open=bench[cfg.train_sessions].open
    benchmark_shares=cfg.initial_equity/benchmark_open  # costless fractional comparison baseline
    for start in range(cfg.train_sessions,n-cfg.test_sessions+1,cfg.test_sessions):
        train_start=start-cfg.train_sessions
        scores=tuple(_training_candidate(bars,train_start+common_warmup,start,p,cfg)
                     for p in sorted(cfg.candidates))
        admissible=[s for s in scores if not s.breached and s.train_drawdown<cfg.max_drawdown]
        selected=None
        if admissible:
            best=max(admissible,key=lambda s:(s.train_return,-s.train_drawdown,-s.slow,-s.fast))
            selected=(best.fast,best.slow)
        prev=ledger.last_equity
        before=len(ledger.fills)
        for i in range(start,start+cfg.test_sessions):
            eq=_step(ledger,bars,i,selected,cfg)
            for price in (bench[i].open,bench[i].close):
                be=benchmark_shares*price
                benchmark_peak=max(benchmark_peak,be)
                benchmark_dd=max(benchmark_dd,1-be/benchmark_peak)
            curve.append(EquityPoint(bars[i].date,eq,be))
        folds.append(Fold(bars[train_start].date,bars[start-1].date,bars[start].date,
                          bars[start+cfg.test_sessions-1].date,cfg.train_sessions,cfg.test_sessions,
                          scores,selected,ledger.last_equity/prev-1,len(ledger.fills)-before))
    dates=[p.date for p in curve]
    strategy=_metrics(cfg.initial_equity,[p.equity for p in curve],dates,ledger.max_dd)
    benchmark_metrics=_metrics(cfg.initial_equity,[p.benchmark_equity for p in curve],dates,benchmark_dd)
    fill_count=len(ledger.fills)
    avg_equity=sum(p.equity for p in curve)/D(len(curve))
    turnover=sum((f.fill_price*f.shares for f in ledger.fills),D(0))/avg_equity
    mechanical_rejections=[]
    if len(folds)<cfg.min_folds:
        mechanical_rejections.append("insufficient_folds")
    if fill_count<cfg.min_trades:
        mechanical_rejections.append("insufficient_filled_sides")
    if ledger.halted_on or strategy.max_drawdown>=cfg.max_drawdown:
        mechanical_rejections.append("drawdown_threshold_breached")
    if strategy.total_return<=0:
        mechanical_rejections.append("nonpositive_oos_return")
    if strategy.sharpe is None or strategy.sharpe<=0:
        mechanical_rejections.append("nonpositive_or_undefined_oos_sharpe")
    evidence_rejections=[]
    if data.provenance.status=="synthetic":
        evidence_rejections.append("synthetic_input")
    else:
        evidence_rejections.append("historical_source_not_independently_verified")
    if not data.universe.complete_universe_verified:
        evidence_rejections.append("point_in_time_universe_not_verified")
    reasons=tuple(mechanical_rejections+evidence_rejections)
    return Evaluation(data.provenance.status,data.asset,data.benchmark,data.provenance,data.universe,
                      cfg,tuple(folds),strategy,benchmark_metrics,tuple(curve),tuple(ledger.fills),
                      sum((f.commission for f in ledger.fills),D(0)),
                      sum((f.spread_cost for f in ledger.fills),D(0)),
                      sum((f.slippage_cost for f in ledger.fills),D(0)),
                      turnover,tuple(sorted(ledger.rejected.items())),ledger.halted_on,
                      ledger.shares,n-cfg.train_sessions-len(curve),reasons,
                      not mechanical_rejections,not reasons,(
                      "Imported price data, calendar and adjustment declarations are not independently verified.",
                      "One selected asset and benchmark; no proof of delisted or full point-in-time universe coverage.",
                      "Selection among fixed candidate pairs occurs only on the preceding rolling training window; adaptive strategy choice, repeated experiments and data snooping can still bias results.",
                      "Synthetic tests do not establish real market performance.",
                      "Spread, slippage, liquidity and fees are fixed assumptions; split-adjusted reference fills are approximate, dividends and taxes omitted.",
                      "The 15% drawdown pause blocks new buys, permits attempted risk-reducing exits, and does not guarantee a maximum loss or executable exit.",
                      "Benchmark is costless fractional buy-and-hold; no matching risk exposure or dividend reinvestment.",
                      "Research-only in-memory simulation; no real orders, approval workflow or market connectivity."))
