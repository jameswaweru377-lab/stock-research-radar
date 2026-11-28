"""Deterministic test fixtures only; no provider, credential or market requests."""
from dataclasses import replace
from datetime import date, timedelta
from decimal import Decimal as D
import io
import unittest

from quant.history import import_history_text
from quant.technical_validation import (
    TechnicalValidationError, evaluate_technical_strategy, technical_report_dict, signal_components,
)


def fixture(n=756, asset_fn=None, spy_fn=None, volume=1_000_000):
    dates=[]
    day=date(2021,1,4)
    while len(dates)<n:
        if day.weekday()<5:
            dates.append(day)
        day+=timedelta(days=1)
    # Construct alternating multi-week positive and negative trends. Fixture only.
    asset_fn=asset_fn or (lambda i:D(50)+D(i%140 if i%280<140 else 140-i%140)/D(4)+D(i)/D(100))
    spy_fn=spy_fn or (lambda i:D(100)+D(i)/D(50))
    csv=io.StringIO()
    csv.write("symbol,date,open,high,low,close,volume\n")
    for symbol, price in (("SYN_TEST",asset_fn),("SPY",spy_fn)):
        for i,d in enumerate(dates):
            p=price(i)
            csv.write(f"{symbol},{d},{p},{p},{p},{p},{volume}\n")
    return import_history_text(csv.getvalue(),asset="SYN_TEST",benchmark="SPY",source="Constructed unit-test fixture",
                               retrieved_at="2027-01-01T00:00:00Z",kind="synthetic",
                               adjustment_method="synthetic_no_corporate_actions",authorized=True)


class TechnicalValidationTests(unittest.TestCase):
    def test_uses_only_completed_signal_sessions(self):
        data=fixture()
        i=300
        signal=signal_components(data.asset_bars,data.benchmark_bars,i)
        past=data.asset_bars[:i]
        self.assertEqual(signal.date,past[-1].date)
        self.assertEqual(signal.sma20,sum(b.close for b in past[-20:])/20)
        self.assertEqual(signal.sma50,sum(b.close for b in past[-50:])/50)
        self.assertEqual(signal.relative_return_63,past[-1].close/past[-64].close-
                         data.benchmark_bars[i-1].close/data.benchmark_bars[i-64].close)
        changed=tuple(replace(bar,close=D(9999),open=D(9999),high=D(9999),low=D(9999))
                      if index>=i else bar for index,bar in enumerate(data.asset_bars))
        self.assertEqual(signal,signal_components(changed,data.benchmark_bars,i))

    def test_rolling_train_only_selection_and_out_of_sample_fold_alignment(self):
        data=fixture()
        report=evaluate_technical_strategy(data)
        self.assertEqual(len(report.folds),8)
        self.assertEqual(len(report.equity_curve),8*63)
        for i,fold in enumerate(report.folds):
            start=252+i*63
            self.assertEqual(fold.train_start,data.asset_bars[start-252].date)
            self.assertEqual(fold.train_end,data.asset_bars[start-1].date)
            self.assertEqual(fold.test_start,data.asset_bars[start].date)
            self.assertEqual(fold.test_end,data.asset_bars[start+62].date)
            self.assertEqual([candidate.threshold for candidate in fold.candidates],[D(0),D(".02"),D(".05")])
            admissible=[c for c in fold.candidates if c.eligible]
            winner=max(admissible,key=lambda c:(c.train_return,-c.train_drawdown,c.threshold)) if admissible else None
            self.assertEqual(fold.selected_threshold,winner.threshold if winner else None)
        self.assertTrue(all(fill.signal_date < fill.execution_date for fill in report.fills))
        self.assertEqual(report.provenance.sha256,data.provenance.sha256)
        self.assertEqual(report.status,"synthetic")
        self.assertFalse(report.research_qualified)
        self.assertFalse(report.live_execution)
        self.assertEqual(report.report_type,"technical_price_signal_validation")
        self.assertIn("synthetic_input",report.rejection_reasons)

    def test_future_changes_cannot_change_earlier_fold_selection_or_earlier_test_equity(self):
        original=fixture()
        cutoff=315
        changed=fixture(asset_fn=lambda i: original.asset_bars[i].close if i<cutoff else D(500)+D(i))
        one=evaluate_technical_strategy(original)
        two=evaluate_technical_strategy(changed)
        self.assertEqual(one.folds[0],two.folds[0])
        self.assertEqual(one.equity_curve[:63],two.equity_curve[:63])
        self.assertEqual([f for f in one.fills if f.execution_date<original.asset_bars[cutoff].date],
                         [f for f in two.fills if f.execution_date<original.asset_bars[cutoff].date])

    def test_test_period_cannot_change_its_threshold_decision(self):
        original=fixture()
        changed=fixture(asset_fn=lambda i: original.asset_bars[i].close if i<252 else original.asset_bars[i].close*D("1.10"))
        one=evaluate_technical_strategy(original)
        two=evaluate_technical_strategy(changed)
        self.assertEqual(one.folds[0].candidates,two.folds[0].candidates)
        self.assertEqual(one.folds[0].selected_threshold,two.folds[0].selected_threshold)

    def test_drawdown_breach_permanently_blocks_new_buys(self):
        data=fixture(asset_fn=lambda i: D(50)+D(i)/5 if i<270 else D(400) if i==270 else D(1)+D(i-271)/1000,
                     spy_fn=lambda i:D(100))
        result=evaluate_technical_strategy(data)
        self.assertEqual(result.halted_on,data.asset_bars[271].date)
        self.assertGreaterEqual(result.strategy.max_drawdown,D(".15"))
        self.assertTrue(any(f.side=="SELL" and f.execution_date>result.halted_on for f in result.fills))
        self.assertTrue(all(f.execution_date<result.halted_on for f in result.fills if f.side=="BUY"))
        self.assertFalse(result.mechanical_pass)
        self.assertIn("drawdown_threshold_breached",result.rejection_reasons)

    def test_partial_tail_is_reported_and_not_evaluated(self):
        result=evaluate_technical_strategy(fixture(n=455))
        self.assertEqual(len(result.folds),3)
        self.assertEqual(len(result.equity_curve),189)
        self.assertEqual(result.unused_tail_sessions,14)

    def test_baselines_same_budget_and_target_with_actual_costs(self):
        data=fixture()
        result=evaluate_technical_strategy(data)
        self.assertEqual(result.strategy.initial_equity,D(10000))
        self.assertEqual(result.asset_buy_hold.initial_equity,result.strategy.initial_equity)
        self.assertEqual(result.spy_buy_hold.initial_equity,result.strategy.initial_equity)
        self.assertEqual(result.baseline_fills[0].shares,int(D(1000)/data.asset_bars[251].close))
        self.assertEqual(result.baseline_fills[1].shares,int(D(1000)/data.benchmark_bars[251].close))
        self.assertEqual(result.baseline_fills[0].execution_date,data.asset_bars[252].date)
        self.assertEqual(result.baseline_fills[1].execution_date,data.asset_bars[252].date)
        self.assertTrue(all(fill.commission>0 and fill.spread_cost>0 and fill.slippage_cost>0 for fill in result.baseline_fills))
        self.assertTrue(all(fill.commission>0 and fill.spread_cost>0 and fill.slippage_cost>0 for fill in result.fills))
        self.assertGreater(result.turnover,D(0))
        self.assertGreater(result.asset_buy_hold.total_return,D("-1"))
        self.assertEqual(len(result.equity_curve),len(result.folds)*63)

    def test_flat_signal_rejected_even_if_costless_cash_beats_buy_hold(self):
        result=evaluate_technical_strategy(fixture(asset_fn=lambda i:D(50),spy_fn=lambda i:D(100)))
        self.assertFalse(result.mechanical_pass)
        self.assertEqual(result.strategy.total_return,D(0))
        self.assertEqual(len(result.fills),0)
        self.assertIn("nonpositive_oos_return",result.rejection_reasons)
        self.assertIn("insufficient_filled_sides",result.rejection_reasons)
        self.assertIn("nonpositive_or_undefined_oos_sharpe",result.rejection_reasons)

    def test_rejects_incomplete_invalid_or_unauthorized_evidence(self):
        data=fixture()
        with self.assertRaises(TechnicalValidationError):
            evaluate_technical_strategy(fixture(n=440))
        with self.assertRaises(TechnicalValidationError):
            evaluate_technical_strategy(replace(data,benchmark_bars=data.benchmark_bars[:-1]))
        with self.assertRaises(TechnicalValidationError):
            evaluate_technical_strategy(replace(data,benchmark="QQQ"))
        with self.assertRaises(TechnicalValidationError):
            evaluate_technical_strategy(replace(data,provenance=replace(data.provenance,user_attested_authorized=False)))
        with self.assertRaises(TechnicalValidationError):
            evaluate_technical_strategy(fixture(volume=1))
        with self.assertRaises(TechnicalValidationError):
            evaluate_technical_strategy(replace(data,asset_bars=(replace(data.asset_bars[0],volume=0),*data.asset_bars[1:])))

    def test_report_version_and_scope_explicit(self):
        payload=technical_report_dict(evaluate_technical_strategy(fixture()))
        self.assertEqual(payload["schema_version"],1)
        self.assertEqual(payload["report_type"],"technical_price_signal_validation")
        self.assertEqual(payload["phase2_composite_score_validated"],False)
        self.assertEqual(payload["live_execution"],False)
        self.assertFalse(payload["research_qualified"])
        self.assertEqual(payload["config"]["thresholds"],["0","0.02","0.05"])
        self.assertTrue(any("point-in-time" in item for item in payload["limitations"]))


if __name__=="__main__":
    unittest.main()
