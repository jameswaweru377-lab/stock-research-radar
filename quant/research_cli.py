"""Offline walk-forward CLI. Caller must attest authorization to use inputs."""
import argparse
from dataclasses import asdict
from decimal import Decimal, InvalidOperation
import json

from .history import import_history, HistoryError
from .walk_forward import evaluate, Evaluation, EvaluationConfig, CostAssumptions, EvaluationError


def report_dict(result: Evaluation) -> dict:
    """Versioned JSON-compatible audit report; dates and Decimals are strings."""
    if not isinstance(result,Evaluation):
        raise ValueError("Evaluation required")
    report=json.loads(json.dumps(asdict(result),default=str))
    report.update(schema_version=1,report_type="historical_walk_forward",live_execution=False,
                  data_label=("SYNTHETIC DATA ONLY" if result.status=="synthetic"
                              else "USER-SUPPLIED HISTORICAL CSV (UNVERIFIED)"))
    return report


def _candidate(raw):
    try:
        fast,slow=map(int,raw.split(":"))
        return fast,slow
    except ValueError as exc:
        raise argparse.ArgumentTypeError("Expected FAST:SLOW whole-number pair") from exc


def _decimal(raw):
    try:
        if len(raw)>32:
            raise ValueError("Decimal is too long")
        return Decimal(raw)
    except (InvalidOperation,TypeError,ValueError) as exc:
        raise argparse.ArgumentTypeError("Expected decimal fraction or amount") from exc


def main():
    defaults=EvaluationConfig()
    parser=argparse.ArgumentParser(description="Offline chronological trend/defensive research; no real orders")
    parser.add_argument("csv",help="Authorized local daily USD CSV containing one asset and benchmark")
    parser.add_argument("--asset",required=True)
    parser.add_argument("--benchmark",required=True)
    parser.add_argument("--source",required=True,help="Exact source or dataset identifier from your authorized provider")
    parser.add_argument("--retrieved-at",required=True,help="Actual retrieval ISO timestamp including timezone offset")
    parser.add_argument("--kind",choices=("historical","synthetic"),default="historical")
    parser.add_argument("--adjustment-method",required=True,choices=("split_adjusted_ohlcv","synthetic_no_corporate_actions"))
    parser.add_argument("--authorized",action="store_true",help="Attest authorization to use supplied CSV and membership data")
    parser.add_argument("--membership",help="Optional local point-in-time membership evidence CSV")
    parser.add_argument("--train-sessions",type=int,default=defaults.train_sessions)
    parser.add_argument("--test-sessions",type=int,default=defaults.test_sessions)
    parser.add_argument("--candidate",type=_candidate,action="append",help="Repeat for a predefined FAST:SLOW pair")
    parser.add_argument("--min-folds",type=int,default=defaults.min_folds)
    parser.add_argument("--min-trades",type=int,default=defaults.min_trades)
    parser.add_argument("--half-spread",type=_decimal,default=defaults.costs.half_spread)
    parser.add_argument("--slippage",type=_decimal,default=defaults.costs.slippage)
    parser.add_argument("--commission",type=_decimal,default=defaults.costs.commission)
    parser.add_argument("--max-drawdown",type=_decimal,default=defaults.max_drawdown)
    args=parser.parse_args()
    try:
        config=EvaluationConfig(train_sessions=args.train_sessions,test_sessions=args.test_sessions,
                    candidates=tuple(args.candidate) if args.candidate else defaults.candidates,
                    min_folds=args.min_folds,min_trades=args.min_trades,
                    costs=CostAssumptions(args.half_spread,args.slippage,args.commission),
                    max_drawdown=args.max_drawdown)
        data=import_history(args.csv,asset=args.asset,benchmark=args.benchmark,source=args.source,
                     retrieved_at=args.retrieved_at,adjustment_method=args.adjustment_method,
                     kind=args.kind,authorized=args.authorized,membership_file=args.membership)
        print(json.dumps(report_dict(evaluate(data,config)),indent=2,allow_nan=False))
    except (HistoryError,EvaluationError,ValueError,ArithmeticError) as exc:
        parser.error(str(exc))


if __name__=="__main__":
    main()
