"""Run the bundled synthetic demo without network access."""
import argparse
from collections import Counter
from dataclasses import asdict
from decimal import Decimal
import json
import hashlib
from pathlib import Path

from .data import load_bars
from .risk import RiskConfig
from .simulation import run_backtest


def main():
    parser = argparse.ArgumentParser(description="SYNTHETIC DEMO ONLY. No real orders.")
    parser.add_argument("--approve-demo", action="store_true",
                        help="Allow hypothetical fills on bundled synthetic fixture only")
    parser.add_argument("--max-drawdown", type=Decimal, default=Decimal(".15"),
                        help="Drawdown pause threshold as a fraction; >0 and <=0.15")
    args = parser.parse_args()
    try:
        config=RiskConfig(max_drawdown=args.max_drawdown)
    except ValueError as exc:
        parser.error(str(exc))
    fixture=Path(__file__).parent/"synthetic_bars.csv"
    data=load_bars(fixture)
    result=run_backtest(data,approve_demo=args.approve_demo,risk_config=config)
    output=asdict(result)
    market=data["DEMO_MARKET"]
    output["schema_version"]=1
    output["status"]="demo"
    output["provenance"]={
        "source":market[0].source,
        "status":"demo",
        "dataset":"quant/synthetic_bars.csv",
        "sha256":hashlib.sha256(fixture.read_text(encoding="utf-8").encode("utf-8")).hexdigest(),
        "as_of":market[-1].date.isoformat(),
        "first_session":market[0].date.isoformat(),
        "retrieved_at":market[0].retrieved_at.isoformat(),
        "adjustment_method":market[0].adjustment_method,
        "currency":"USD",
        "session_count":len(market),
        "asset_count":len(data)-1,
        "benchmark_symbol":"DEMO_MARKET",
    }
    output["limitations"]=[
        "Constructed synthetic daily bars only; no actual market or historical evidence.",
        "Weekday labels are not a verified exchange calendar.",
        "No point-in-time universe, corporate actions, delisted securities, or proof of survivorship-free data.",
        "No live connectivity, broker execution, durable human authorization or real-money orders.",
        "Illustrative rules and fixed costs; not validated profitability or execution performance.",
        "Observed drawdown pause trigger does not guarantee a maximum loss.",
        "Open ending positions remain marked; benchmark excludes fees and dividends.",
    ]
    output["live_execution"]=False
    output["synthetic_fill_approval"]=args.approve_demo
    output["risk_config"]=asdict(config)
    output["regime_counts"]=dict(Counter(p.regime.value for p in result.equity_curve))
    print(json.dumps(output,default=str,indent=2))


if __name__ == "__main__":
    main()
