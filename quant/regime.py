"""Observable trailing market regime, not a prediction."""
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from enum import Enum
from statistics import pstdev
from .data import validate_series

D = Decimal

class Regime(str, Enum):
    INSUFFICIENT = "insufficient_data"
    RISK_ON = "risk_on"
    RISK_OFF = "risk_off"
    NEUTRAL = "neutral"
    VOLATILE = "volatile"


@dataclass(frozen=True)
class RegimeResult:
    regime: Regime
    as_of: date | None
    fast_ma: Decimal | None = None
    slow_ma: Decimal | None = None
    volatility: Decimal | None = None


def classify(history) -> RegimeResult:
    """Use only supplied closes, with 5/20-session means and 10 daily returns."""
    if history:
        validate_series(history)
    if len(history) < 20:
        return RegimeResult(Regime.INSUFFICIENT, history[-1].date if history else None)
    closes = [bar.close for bar in history[-20:]]
    fast = sum(closes[-5:]) / D(5)
    slow = sum(closes) / D(20)
    returns = [closes[i] / closes[i-1] - 1 for i in range(len(closes)-10, len(closes))]
    vol = pstdev(returns)
    if vol >= D(".015"):
        regime = Regime.VOLATILE
    elif fast > slow * D("1.005"):
        regime = Regime.RISK_ON
    elif fast < slow * D(".995"):
        regime = Regime.RISK_OFF
    else:
        regime = Regime.NEUTRAL
    return RegimeResult(regime, history[-1].date, fast, slow, vol)
