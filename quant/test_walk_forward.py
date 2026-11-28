"""Reproducibility and timing checks using only synthetic in-memory test CSVs."""
from dataclasses import replace
from decimal import Decimal as D
from pathlib import Path
import tempfile
import unittest

from quant.test_history import fixture_rows, write_fixture, load_fixture
from quant.walk_forward import EvaluationConfig, evaluate, CostAssumptions, EvaluationError


class WalkForwardTests(unittest.TestCase):
    def setUp(self):
        self.temp=tempfile.TemporaryDirectory()
        self.csv=Path(self.temp.name)/"synthetic.csv"
        write_fixture(self.csv,fixture_rows(180))
        self.data=load_fixture(self.csv)
        self.config=EvaluationConfig(train_sessions=45,test_sessions=20,
          candidates=((3,10),(5,15)),min_folds=3,min_trades=1)

    def tearDown(self):
        self.temp.cleanup()

    def test_train_test_chronology_and_disjoint_test_windows(self):
        r=evaluate(self.data,self.config)
        self.assertGreaterEqual(len(r.folds),3)
        for f in r.folds:
            self.assertLess(f.train_end,f.test_start)
            self.assertEqual(f.train_sessions,45)
            self.assertEqual(f.test_sessions,20)
        for a,b in zip(r.folds,r.folds[1:]):
            self.assertLess(a.test_end,b.test_start)
        self.assertEqual(len(r.equity_curve),len(r.folds)*20)

    def test_fills_previous_close_next_open_and_explicit_costs(self):
        r=evaluate(self.data,self.config)
        self.assertGreater(len(r.fills),0)
        bars=self.data.asset_bars
        for f in r.fills:
            i=next(i for i,b in enumerate(bars) if b.date==f.execution_date)
            self.assertEqual(f.signal_date,bars[i-1].date)
            self.assertEqual(f.reference_price,bars[i].open)
            rate=self.config.costs.half_spread+self.config.costs.slippage
            self.assertEqual(f.fill_price,bars[i].open*(1+rate if f.side=="BUY" else 1-rate))
        self.assertGreater(r.commissions,D(0))
        self.assertGreater(r.spread_cost,D(0))
        self.assertGreater(r.slippage_cost,D(0))

    def test_future_changes_cannot_affect_first_fold_selection_and_fills(self):
        r=evaluate(self.data,self.config)
        rows=fixture_rows(180)
        # Modify only synthetic prices after the first 65 sessions.
        for row in rows[65:180]:
            for i in range(2,6):
                row[i]=str(D(row[i])*2)
        write_fixture(self.csv,rows)
        altered=evaluate(load_fixture(self.csv),self.config)
        a,b=r.folds[0],altered.folds[0]
        self.assertEqual(a,b)
        self.assertEqual([f for f in r.fills if f.execution_date<=a.test_end],
                         [f for f in altered.fills if f.execution_date<=b.test_end])

    def test_exact_reproducibility_and_metrics(self):
        r=evaluate(self.data,self.config)
        self.assertEqual(r,evaluate(self.data,self.config))
        self.assertIsNotNone(r.strategy.cagr)
        self.assertIsNotNone(r.strategy.annualized_volatility)
        self.assertIsNotNone(r.strategy.sharpe)
        self.assertGreaterEqual(r.strategy.max_drawdown,D(0))
        self.assertGreater(r.turnover,D(0))

    def test_synthetic_and_missing_universe_evidence_reject_evidence_claim(self):
        r=evaluate(self.data,self.config)
        self.assertEqual(r.status,"synthetic")
        self.assertIn("synthetic_input",r.rejection_reasons)
        self.assertIn("point_in_time_universe_not_verified",r.rejection_reasons)
        self.assertFalse(r.research_qualified)

    def test_costs_reduce_equity_on_fixture(self):
        with_cost=evaluate(self.data,self.config)
        no_cost=evaluate(self.data,replace(self.config,costs=CostAssumptions(D(0),D(0),D(0))))
        self.assertLess(with_cost.strategy.ending_equity,no_cost.strategy.ending_equity)

    def test_minimum_sample_and_trade_criteria_are_explicit(self):
        r=evaluate(self.data,replace(self.config,min_folds=20,min_trades=50))
        self.assertIn("insufficient_folds",r.rejection_reasons)
        self.assertIn("insufficient_filled_sides",r.rejection_reasons)
        self.assertFalse(r.mechanical_pass)

    def test_insufficient_complete_folds_rejected(self):
        with self.assertRaises(EvaluationError):
            evaluate(self.data,replace(self.config,train_sessions=160,test_sessions=30))

    def test_drawdown_cannot_exceed_policy_setting(self):
        with self.assertRaises(ValueError):
            replace(self.config,max_drawdown=D(".16"))

    def test_drawdown_latch_blocks_later_buys_and_permits_reducing_sell(self):
        r=evaluate(self.data,replace(self.config,max_drawdown=D(".001"),costs=CostAssumptions(D(0),D(0),D(0))))
        self.assertIsNotNone(r.halted_on)
        self.assertTrue(all(f.execution_date<=r.halted_on or f.side=="SELL" for f in r.fills))
        self.assertTrue(any(f.execution_date>r.halted_on and f.side=="SELL" for f in r.fills))
        self.assertEqual(r.ending_open_shares,0)

    def test_benchmark_uses_same_out_of_sample_span(self):
        r=evaluate(self.data,self.config)
        bench=self.data.benchmark_bars
        first=bench[self.config.train_sessions]
        last=bench[self.config.train_sessions+len(r.equity_curve)-1]
        expected=last.close/first.open-1
        self.assertAlmostEqual(r.benchmark_metrics.total_return,expected,places=25)
        self.assertEqual(r.unused_tail_sessions,len(bench)-self.config.train_sessions-len(r.equity_curve))

    def test_serialized_report_has_explicit_status_and_schema(self):
        from quant.research_cli import report_dict
        r=report_dict(evaluate(self.data,self.config))
        self.assertEqual(r["schema_version"],1)
        self.assertEqual(r["report_type"],"historical_walk_forward")
        self.assertFalse(r["live_execution"])
        self.assertEqual(r["status"],"synthetic")
        self.assertIsInstance(r["strategy"]["total_return"],str)
        self.assertFalse(r["research_qualified"])
        self.assertEqual(r["provenance"]["sha256"],self.data.provenance.sha256)

    def test_cli_outputs_json_with_source_and_rejection_reasons(self):
        import json,subprocess,sys
        command=[sys.executable,"-m","quant.research_cli",str(self.csv),
                 "--asset","SYN_ASSET","--benchmark","SYN_BENCH","--source","invented fixture",
                 "--retrieved-at","2025-01-01T00:00:00Z",
                 "--kind","synthetic","--adjustment-method","synthetic_no_corporate_actions",
                 "--authorized","--train-sessions","45","--test-sessions","20",
                 "--candidate","3:10","--candidate","5:15"]
        response=subprocess.run(command,capture_output=True,text=True,check=True)
        report=json.loads(response.stdout)
        self.assertEqual(report["status"],"synthetic")
        self.assertIn("synthetic_input",report["rejection_reasons"])
        denied=subprocess.run([a for a in command if a!="--authorized"],capture_output=True,text=True)
        self.assertNotEqual(denied.returncode,0)
