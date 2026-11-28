import csv
import tempfile
import unittest
from pathlib import Path
from dataclasses import replace
from datetime import timedelta
from decimal import Decimal as D

from quant.data import load_bars, DataError
from quant.regime import classify, Regime
from quant.risk import RiskConfig, RiskState, Holding, Proposal, Approval, assess
from quant.simulation import run_backtest, CostModel

FIXTURE = Path(__file__).resolve().parent / "synthetic_bars.csv"

class DataTests(unittest.TestCase):
    def setUp(self):
        with FIXTURE.open(newline="") as file:
            self.rows = list(csv.DictReader(file))

    def changed_fixture(self, change):
        rows = [row.copy() for row in self.rows]
        change(rows)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp)/"bad.csv"
            with path.open("w",newline="") as f:
                w=csv.DictWriter(f, fieldnames=self.rows[0].keys())
                w.writeheader()
                w.writerows(rows)
            return load_bars(path)

    def test_demo_fixture_has_aligned_dates_and_provenance(self):
        data = load_bars(FIXTURE)
        self.assertEqual(len(data["DEMO_MARKET"]),80)
        self.assertEqual(data["DEMO_ALPHA"][0].status,"demo")
        self.assertEqual(data["DEMO_ALPHA"][0].source,"synthetic_demo_fixture_v1")
        self.assertEqual(data["DEMO_ALPHA"][0].date,data["DEMO_BETA"][0].date)

    def test_rejects_duplicate_bar(self):
        with self.assertRaises(DataError):
            self.changed_fixture(lambda rows: rows.append(rows[0]))

    def test_rejects_nonfinite_price(self):
        with self.assertRaises(DataError):
            self.changed_fixture(lambda rows: rows[0].update(close="NaN"))

    def test_rejects_invalid_ohlc(self):
        with self.assertRaises(DataError):
            self.changed_fixture(lambda rows: rows[0].update(low="999"))

    def test_rejects_unaligned_date(self):
        with self.assertRaises(DataError):
            self.changed_fixture(lambda rows: rows.pop())

    def test_rejects_unsupported_status(self):
        with self.assertRaises(DataError):
            self.changed_fixture(lambda rows: rows[0].update(status="live"))

    def test_rejects_missing_provenance(self):
        with self.assertRaises(DataError):
            self.changed_fixture(lambda rows: rows[0].update(source=""))

    def test_rejects_future_data_timestamp(self):
        with self.assertRaises(DataError):
            self.changed_fixture(lambda rows: rows[0].update(retrieved_at="2020-05-01T00:00:00Z"))


class RegimeTests(unittest.TestCase):
    def setUp(self):
        self.market = load_bars(FIXTURE)["DEMO_MARKET"]

    def test_insufficient_history(self):
        self.assertEqual(classify(self.market[:19]).regime,Regime.INSUFFICIENT)

    def test_rising_fixture_window(self):
        result=classify(self.market[:30])
        self.assertEqual(result.regime,Regime.RISK_ON)
        self.assertGreater(result.fast_ma,result.slow_ma)
        self.assertIsNotNone(result.volatility)

    def test_declining_fixture_window(self):
        self.assertEqual(classify(self.market[:50]).regime,Regime.RISK_OFF)

    def test_volatile_fixture_window(self):
        self.assertEqual(classify(self.market[:63]).regime,Regime.VOLATILE)

    def test_classification_as_of_last_supplied_bar(self):
        result=classify(self.market[:30])
        self.assertEqual(result.as_of,self.market[29].date)


class RiskTests(unittest.TestCase):
    def setUp(self):
        fixture = load_bars(FIXTURE)["DEMO_ALPHA"]
        self.history = fixture[:30]
        self.state = RiskState(equity=D("10000"), peak_equity=D("10000"),
            cash=D("10000"), holdings=(), data_ok=True, connected=True, kill_switch=False,
            session_date=fixture[30].date, expected_signal_date=fixture[29].date)
        self.order = Proposal("sample-1","DEMO_ALPHA","Technology","BUY",10,
            fixture[29].date,fixture[30].date,D("50"),D("1"),D("50"))
        self.approval=Approval(self.order,True)

    def reasons(self, order=None, state=None, approval=None, **config):
        return assess(order or self.order, state or self.state, self.history,
                      RiskConfig(**config), approval).reasons

    def test_good_proposal_allowed(self):
        self.assertTrue(assess(self.order,self.state,self.history,RiskConfig(),self.approval).allowed)

    def test_missing_approval_fails_closed(self):
        self.assertIn("human_approval_required",self.reasons())

    def test_approval_bound_to_exact_terms(self):
        modified=replace(self.order,shares=11)
        self.assertIn("human_approval_required",self.reasons(order=modified,approval=self.approval))

    def test_hard_drawdown_threshold_inclusive(self):
        self.assertIn("max_drawdown",self.reasons(state=replace(self.state,equity=D("8500"),cash=D("8500")),
                                                         approval=self.approval))

    def test_tighter_drawdown_config_respected(self):
        self.assertIn("max_drawdown",self.reasons(state=replace(self.state,equity=D("9000"),cash=D("9000")),
                                                         approval=self.approval,max_drawdown=D(".1")))

    def test_drawdown_not_configurable_above_fifteen_percent(self):
        with self.assertRaises(ValueError):
            RiskConfig(max_drawdown=D(".151"))

    def test_connection_unknown_is_denied(self):
        self.assertIn("connection_unavailable",self.reasons(state=replace(self.state,connected=None),approval=self.approval))

    def test_kill_switch_denied(self):
        self.assertIn("kill_switch",self.reasons(state=replace(self.state,kill_switch=True),approval=self.approval))

    def test_unknown_kill_switch_denied(self):
        self.assertIn("kill_switch",self.reasons(state=replace(self.state,kill_switch=None),approval=self.approval))

    def test_unknown_data_quality_denied(self):
        self.assertIn("data_quality",self.reasons(state=replace(self.state,data_ok=None),approval=self.approval))

    def test_stale_history_denied(self):
        result=assess(self.order,self.state,self.history[:-1],RiskConfig(),self.approval)
        self.assertIn("stale_or_missing_history",result.reasons)

    def test_position_limit(self):
        order=replace(self.order,shares=41)
        self.assertIn("position_limit",self.reasons(order=order,approval=Approval(order,True)))

    def test_sector_limit(self):
        state=replace(self.state,cash=D("7200"),
                      holdings=(Holding("DEMO_OTHER","Technology",28,D("100")),))
        order=replace(self.order,shares=10)
        self.assertIn("sector_limit",self.reasons(order=order,state=state,approval=Approval(order,True)))

    def test_liquidity_gate(self):
        self.assertIn("liquidity_limit",self.reasons(approval=self.approval,max_adv_fraction=D(".000001")))

    def test_no_short_selling(self):
        order=replace(self.order,side="SELL")
        self.assertIn("short_position",self.reasons(order=order,approval=Approval(order,True)))

    def test_insufficient_cash(self):
        state=replace(self.state,cash=D("100"),
                      holdings=(Holding("DEMO_OTHER","Health Care",99,D("100")),))
        self.assertIn("insufficient_cash",self.reasons(state=state,approval=self.approval))

    def test_projected_cost_breach_denied(self):
        order=replace(self.order,fee=D("2"))
        result=assess(order,self.state,self.history,RiskConfig(max_drawdown=D(".0001")),Approval(order,True))
        self.assertIn("post_fill_drawdown",result.reasons)

    def test_malformed_approval_denied(self):
        result=assess(self.order,self.state,self.history,RiskConfig(),True)
        self.assertFalse(result.allowed)
        self.assertIn("human_approval_required",result.reasons)

    def test_invalid_state_denied(self):
        result=assess(self.order,None,self.history,RiskConfig(),self.approval)
        self.assertFalse(result.allowed)

    def test_signal_execution_must_be_different_dates(self):
        order=replace(self.order,execution_date=self.order.signal_date)
        self.assertIn("time_alignment",self.reasons(order=order,approval=Approval(order,True)))

    def test_missing_reference_mark_denied(self):
        order=replace(self.order,reference_price=None)
        self.assertIn("invalid_proposal",self.reasons(order=order,approval=Approval(order,True)))

    def test_nonfinite_order_denied(self):
        order=replace(self.order,fill_price=D("NaN"))
        self.assertIn("invalid_proposal",self.reasons(order=order,approval=Approval(order,True)))


class SimulationTests(unittest.TestCase):
    def setUp(self):
        self.data=load_bars(FIXTURE)

    def test_unapproved_simulation_has_no_fills(self):
        result=run_backtest(self.data,approve_demo=False)
        self.assertEqual(len(result.fills),0)
        self.assertEqual(result.ending_equity,D("10000"))
        self.assertGreater(result.rejected_proposals,0)

    def test_trade_timing_uses_previous_close_and_next_open(self):
        result=run_backtest(self.data,approve_demo=True)
        self.assertGreater(len(result.fills),0)
        for fill in result.fills:
            bars=self.data[fill.proposal.symbol]
            idx=next(i for i,b in enumerate(bars) if b.date==fill.proposal.execution_date)
            self.assertEqual(fill.proposal.signal_date,bars[idx-1].date)
            multiplier=D("1.001") if fill.proposal.side=="BUY" else D(".999")
            self.assertEqual(fill.proposal.fill_price,bars[idx].open*multiplier)

    def test_costs_reduce_equity(self):
        no_cost=run_backtest(self.data,approve_demo=True,costs=CostModel(D(0),D(0)))
        costs=run_backtest(self.data,approve_demo=True)
        self.assertGreater(costs.total_fees,D(0))
        self.assertLess(costs.ending_equity,no_cost.ending_equity)

    def test_deterministic_results_and_benchmark(self):
        first=run_backtest(self.data,approve_demo=True)
        self.assertEqual(first,run_backtest(self.data,approve_demo=True))
        benchmark=self.data["DEMO_MARKET"]
        self.assertEqual(first.benchmark_return,benchmark[-1].close/benchmark[0].close-1)
        self.assertEqual(len(first.equity_curve),len(benchmark))
        self.assertGreaterEqual(first.max_drawdown,D(0))
        self.assertEqual(first.data_label,"SYNTHETIC DEMO ONLY")

    def test_drawdown_trip_latches_and_blocks_new_fills(self):
        result=run_backtest(self.data,approve_demo=True,risk_config=RiskConfig(max_drawdown=D(".001")),
                            costs=CostModel(D(0),D(0)))
        self.assertIsNotNone(result.halted_on)
        self.assertTrue(all(f.proposal.execution_date<=result.halted_on for f in result.fills))

class CommandLineTests(unittest.TestCase):
    def test_cli_defaults_to_no_simulated_order_approval(self):
        import json, subprocess, sys
        run=subprocess.run([sys.executable,"-m","quant"],cwd=FIXTURE.parents[1],
                           capture_output=True,text=True,check=True)
        result=json.loads(run.stdout)
        self.assertEqual(result["data_label"],"SYNTHETIC DEMO ONLY")
        self.assertEqual(result["fills"],[])
        self.assertGreater(result["rejected_proposals"],0)

    def test_cli_explicit_demo_opt_in(self):
        import json, subprocess, sys
        run=subprocess.run([sys.executable,"-m","quant","--approve-demo"],cwd=FIXTURE.parents[1],
                           capture_output=True,text=True,check=True)
        result=json.loads(run.stdout)
        self.assertGreater(len(result["fills"]),0)
        self.assertFalse(result["live_execution"])
        self.assertEqual(result["status"],"demo")
        self.assertEqual(result["provenance"]["source"],"synthetic_demo_fixture_v1")
        self.assertEqual(result["provenance"]["session_count"],80)
        self.assertEqual(len(result["provenance"]["sha256"]),64)
        self.assertGreater(len(result["limitations"]),0)

    def test_committed_report_is_exactly_reproducible(self):
        import subprocess, sys
        run=subprocess.run([sys.executable,"-m","quant","--approve-demo"],
                           cwd=FIXTURE.parents[1],capture_output=True,text=True,check=True)
        self.assertEqual(run.stdout,(FIXTURE.parent/"demo_report.json").read_text())
