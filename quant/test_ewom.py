from random import Random
import unittest

from quant import ewom


def synthetic_panel(ic_strength, months=60, stocks=200, seed=7):
    """Labelled synthetic data: target = ic_strength * feature + noise."""
    rng = Random(seed)
    panel = {}
    for m in range(months):
        rows = []
        for _ in range(stocks):
            f = rng.gauss(0, 1)
            rows.append((f, ic_strength * f + rng.gauss(0, 1)))
        panel[m] = rows
    return panel


class EwomTests(unittest.TestCase):
    def test_spearman_handles_ties_and_flat_inputs(self):
        self.assertAlmostEqual(ewom.spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1.0)
        self.assertAlmostEqual(ewom.spearman([1, 2, 3, 4], [4, 3, 2, 1]), -1.0)
        self.assertIsNone(ewom.spearman([1, 1, 1], [1, 2, 3]))
        self.assertEqual(ewom.ranks([5, 5, 1]), [2.5, 2.5, 1.0])

    def test_planted_signal_is_recovered_and_null_is_not(self):
        real = [ic for _, ic in ewom.monthly_ics(synthetic_panel(0.3))]
        null = [ic for _, ic in ewom.monthly_ics(synthetic_panel(0.0, seed=11))]
        self.assertGreater(ewom.t_stat(real), 8)
        self.assertLess(abs(ewom.t_stat(null)), 3)

    def test_posterior_stays_near_prior_with_little_data_and_near_data_with_much(self):
        few = ewom.posterior(0.02, 0.01, 0.10, 0.20)[0]
        many = ewom.posterior(0.02, 0.01, 0.10, 0.001)[0]
        self.assertAlmostEqual(few, 0.02, delta=0.003)
        self.assertAlmostEqual(many, 0.10, delta=0.002)
        with self.assertRaises(ValueError):
            ewom.posterior(0.0, 0.0, 0.1, 0.1)

    def test_prior_haircut_and_unpublished_feature(self):
        self.assertAlmostEqual(ewom.haircut_prior(0.05), 0.021)
        self.assertEqual(ewom.haircut_prior(None), 0.0)

    def test_months_to_confirm_matches_the_plan_table(self):
        self.assertEqual(round(ewom.months_to_confirm(0.06, 0.03)), 36)
        self.assertEqual(round(ewom.months_to_confirm(0.06, 0.02)), 81)
        self.assertEqual(round(ewom.months_to_confirm(0.06, 0.01)), 324)

    def test_purged_splits_leave_an_embargo_and_never_overlap(self):
        splits = list(ewom.purged_splits(120, folds=4, horizon=3))
        self.assertEqual(len(splits), 4)
        for train, test in splits:
            self.assertLess(max(train) + 3, min(test) + 1)
            self.assertFalse(set(train) & set(test))

    def test_ridge_and_calibration_on_synthetic_data(self):
        rng = Random(3)
        rows = [[rng.gauss(0, 1), rng.gauss(0, 1)] for _ in range(500)]
        y = [0.5 * r[0] + rng.gauss(0, 0.5) for r in rows]
        w = ewom.ridge(rows, y, alpha=0.01)
        self.assertGreater(w[0], 0.3)
        self.assertLess(abs(w[1]), 0.1)
        score = [r[0] for r in rows]
        cal = ewom.calibration(score, y)
        self.assertAlmostEqual(cal["slope"], 0.5, delta=0.1)
        lo, mid, hi = ewom.interval80(cal["slope"], cal["intercept"], cal["spread"], 1.0)
        self.assertLess(lo, mid)
        self.assertLess(mid, hi)

    def test_tier_rules(self):
        base = dict(preregistered=True, oos_t=3.5, positive_after_costs=True, deflated_ok=True,
                    prior_sign=1, local_t=3.5)
        self.assertEqual(ewom.assign_tier(**base), "Validated")
        self.assertEqual(ewom.assign_tier(**{**base, "deflated_ok": False, "local_t": 2.0}), "Literature-supported")
        self.assertEqual(ewom.assign_tier(**{**base, "preregistered": False, "oos_t": 5, "prior_sign": 0,
                                             "local_t": 5}), "Exploratory")
        self.assertEqual(ewom.assign_tier(**{**base, "oos_t": None, "prior_sign": 1, "local_t": -2.0}), "Exploratory")

    def test_event_types_under_200_are_not_scored(self):
        rng = Random(1)
        small = ewom.event_effect([rng.gauss(0.01, 0.05) for _ in range(199)])
        large = ewom.event_effect([rng.gauss(0.01, 0.05) for _ in range(200)])
        self.assertFalse(small["scored"])
        self.assertTrue(large["scored"])
        self.assertFalse(ewom.event_effect([0.1])["scored"])

    def test_momentum_spread_uses_only_past_data(self):
        rng = Random(5)
        data = {f"ind{i}": [rng.gauss(0.01, 0.04) for _ in range(40)] for i in range(9)}
        base = ewom.momentum_spread(data)
        changed = {k: v[:] for k, v in data.items()}
        changed["ind0"][-1] += 5.0
        after = ewom.momentum_spread(changed)
        self.assertEqual(base[:-1], after[:-1])
        self.assertEqual(len(base), 40 - 13)

    def test_trial_counter_prices_selection_luck(self):
        c = ewom.TrialCounter()
        for i in range(100):
            c.log(f"variant-{i}")
        self.assertGreater(c.expected_max_sharpe(0.3), 0.5)

    def test_newey_west_widens_error_for_autocorrelated_series(self):
        iid = [(-1) ** i * 0.1 for i in range(60)]
        sticky = [0.1] * 30 + [-0.1] * 30
        self.assertGreater(ewom.mean_and_se(sticky)[1], ewom.mean_and_se(iid)[1])

    def test_live_demotion_needs_twelve_months_and_negative_t(self):
        bad = [-0.02, -0.03, -0.01, -0.04, -0.02, -0.03, -0.01, -0.02, -0.03, -0.02, -0.01, -0.04]
        self.assertEqual(ewom.live_demotion(bad[:11]), (False, None))
        self.assertTrue(ewom.live_demotion(bad)[0])
        self.assertFalse(ewom.live_demotion([0.02, 0.03, 0.01, 0.04] * 3)[0])


if __name__ == "__main__":
    unittest.main()
