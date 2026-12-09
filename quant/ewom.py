"""Evidence-Weighted Opportunity Model (EWOM) statistics: phases 2 to 4 building blocks.

Pure standard-library research code. Nothing here reads prices or filings by itself and nothing is
wired into the app. Every function is deterministic and is tested on labelled synthetic data only;
a real result needs the real panel from `point_in_time.py` plus price history.
"""
from math import floor, log, pi, sqrt

OUT_OF_SAMPLE_HAIRCUT = 0.74    # McLean and Pontiff 2016: returns about 26% lower out of sample
POST_PUBLICATION_HAIRCUT = 0.42  # about 58% lower after publication
TIERS = ("Validated", "Literature-supported", "Exploratory")
MIN_EVENTS = 200


def mean(xs):
    return sum(xs) / len(xs)


def ranks(xs):
    order = sorted(range(len(xs)), key=xs.__getitem__)
    out = [0.0] * len(xs)
    i = 0
    while i < len(order):
        j = i
        while j + 1 < len(order) and xs[order[j + 1]] == xs[order[i]]:
            j += 1
        for k in range(i, j + 1):
            out[order[k]] = (i + j) / 2 + 1
        i = j + 1
    return out


def pearson(x, y):
    mx, my = mean(x), mean(y)
    sxx = sum((a - mx) ** 2 for a in x)
    syy = sum((b - my) ** 2 for b in y)
    if sxx == 0 or syy == 0:
        return None
    return sum((a - mx) * (b - my) for a, b in zip(x, y)) / sqrt(sxx * syy)


def spearman(x, y):
    if len(x) != len(y) or len(x) < 3:
        return None
    return pearson(ranks(list(x)), ranks(list(y)))


def rank_normalise(xs):
    """Map values to (0, 1) by rank so outliers cannot dominate; ties share a rank."""
    r = ranks(list(xs))
    return [(v - 0.5) / len(xs) for v in r]


def mean_and_se(series, lags=None):
    """Mean of a monthly series and its Newey-West (Bartlett) standard error."""
    n = len(series)
    if n < 3:
        return None
    m = mean(series)
    lags = floor(4 * (n / 100) ** (2 / 9)) if lags is None else lags
    d = [v - m for v in series]
    gamma0 = sum(v * v for v in d) / n
    var = gamma0
    for k in range(1, min(lags, n - 1) + 1):
        cov = sum(d[i] * d[i - k] for i in range(k, n)) / n
        var += 2 * (1 - k / (lags + 1)) * cov
    return m, sqrt(max(var, 0.0) / n)


def t_stat(series, lags=None):
    result = mean_and_se(series, lags)
    if result is None or result[1] == 0:
        return None
    return result[0] / result[1]


def haircut_prior(published_effect, post_publication=True):
    """Starting belief for a feature: published effect times the decay haircut; none published => 0."""
    if published_effect is None:
        return 0.0
    return published_effect * (POST_PUBLICATION_HAIRCUT if post_publication else OUT_OF_SAMPLE_HAIRCUT)


def posterior(prior_mu, prior_tau, ic_mean, ic_se):
    """Precision-weighted update of a prior by locally measured mean IC. Returns (mean, sd)."""
    if prior_tau <= 0 or ic_se <= 0:
        raise ValueError("uncertainties must be positive")
    wp, wd = 1 / prior_tau ** 2, 1 / ic_se ** 2
    return (prior_mu * wp + ic_mean * wd) / (wp + wd), sqrt(1 / (wp + wd))


def months_to_confirm(s_ic, ic, t=3.0):
    """Months of data for a feature with true mean IC `ic` and monthly IC spread `s_ic` to reach t."""
    return (t * s_ic / ic) ** 2


def monthly_ics(panel):
    """panel: {date: [(feature_value, target)]} -> list of (date, rank IC), skipping thin dates."""
    out = []
    for day in sorted(panel):
        rows = [(f, y) for f, y in panel[day] if f is not None and y is not None]
        if len(rows) >= 30:
            ic = spearman([f for f, _ in rows], [y for _, y in rows])
            if ic is not None:
                out.append((day, ic))
    return out


def purged_splits(n, folds, horizon, min_train=0):
    """Expanding-window splits over n ordered periods. Training stops `horizon` periods before the
    test block, so overlapping forward-return labels cannot leak. Yields (train_idx, test_idx)."""
    size = n // (folds + 1)
    for k in range(1, folds + 1):
        start, stop = k * size, n if k == folds else (k + 1) * size
        train = list(range(0, max(0, start - horizon)))
        if len(train) >= max(min_train, 1):
            yield train, list(range(start, stop))


def solve(a, b):
    n = len(a)
    m = [row[:] + [b[i]] for i, row in enumerate(a)]
    for c in range(n):
        p = max(range(c, n), key=lambda r: abs(m[r][c]))
        if abs(m[p][c]) < 1e-12:
            raise ValueError("singular system")
        m[c], m[p] = m[p], m[c]
        for r in range(n):
            if r != c:
                f = m[r][c] / m[c][c]
                m[r] = [x - f * y for x, y in zip(m[r], m[c])]
    return [m[i][n] / m[i][i] for i in range(n)]


def ridge(rows, target, alpha=1.0):
    """Ridge weights for (already rank-normalised) feature rows; target is centred internally."""
    k = len(rows[0])
    cols = [[r[j] for r in rows] for j in range(k)]
    means = [mean(c) for c in cols]
    ty = mean(target)
    xtx = [[sum((cols[i][t] - means[i]) * (cols[j][t] - means[j]) for t in range(len(rows)))
            + (alpha * len(rows) if i == j else 0.0) for j in range(k)] for i in range(k)]
    xty = [sum((cols[i][t] - means[i]) * (target[t] - ty) for t in range(len(rows))) for i in range(k)]
    return solve(xtx, xty)


def calibration(scores, outcomes, bins=10):
    """OLS slope of outcome on score, residual spread, and the mean outcome per score bin."""
    ms, mo = mean(scores), mean(outcomes)
    sxx = sum((s - ms) ** 2 for s in scores)
    if sxx == 0:
        raise ValueError("scores have no spread")
    slope = sum((s - ms) * (o - mo) for s, o in zip(scores, outcomes)) / sxx
    intercept = mo - slope * ms
    resid = [o - (intercept + slope * s) for s, o in zip(scores, outcomes)]
    spread = sqrt(sum(r * r for r in resid) / max(len(resid) - 2, 1))
    order = sorted(range(len(scores)), key=scores.__getitem__)
    table = []
    for b in range(bins):
        idx = order[b * len(order) // bins:(b + 1) * len(order) // bins]
        if idx:
            table.append((mean([scores[i] for i in idx]), mean([outcomes[i] for i in idx]), len(idx)))
    return {"slope": slope, "intercept": intercept, "spread": spread, "bins": table}


def interval80(slope, intercept, spread, score):
    centre = intercept + slope * score
    return centre - 1.2816 * spread, centre, centre + 1.2816 * spread


def assign_tier(*, preregistered, oos_t, positive_after_costs, deflated_ok, prior_sign, local_t):
    """Validated / Literature-supported / Exploratory, by the rules written in the plan."""
    if preregistered and oos_t is not None and oos_t > 3 and positive_after_costs and deflated_ok:
        return "Validated"
    if prior_sign and local_t is not None and 1 <= local_t <= 3 and prior_sign * local_t > 0:
        return "Literature-supported"
    return "Exploratory"


class TrialCounter:
    """Counts every model variant tried, so selection luck can be priced in."""

    def __init__(self):
        self.trials = []

    def log(self, name):
        self.trials.append(name)
        return len(self.trials)

    def expected_max_sharpe(self, annual_se):
        """Approximate best Sharpe by luck among N zero-skill trials (Bailey and Lopez de Prado)."""
        n = len(self.trials)
        if n < 2:
            return 0.0
        z = sqrt(2 * log(n)) - (log(log(n)) + log(4 * pi)) / (2 * sqrt(2 * log(n)))
        return annual_se * z


def event_effect(abnormal_returns):
    """Mean abnormal return of one event type, its t-stat, and whether it has enough events to score."""
    n = len(abnormal_returns)
    if n < 2:
        return {"n": n, "mean": None, "t": None, "scored": False}
    m = mean(abnormal_returns)
    sd = sqrt(sum((x - m) ** 2 for x in abnormal_returns) / (n - 1))
    return {"n": n, "mean": m, "t": m / (sd / sqrt(n)) if sd else None, "scored": n >= MIN_EVENTS}


def momentum_spread(returns_by_industry, lookback=12, skip=1, top_fraction=1 / 3):
    """Monthly long-short series: buy past winners, short losers, using only data before each month.

    returns_by_industry: {name: [monthly returns, oldest first]}, all the same length.
    """
    names = sorted(returns_by_industry)
    months = len(returns_by_industry[names[0]])
    k = max(1, round(len(names) * top_fraction))
    out = []
    for t in range(lookback + skip, months):
        past = {n: _compound(returns_by_industry[n][t - lookback - skip:t - skip]) for n in names}
        order = sorted(names, key=lambda n: (past[n], n))
        longs, shorts = order[-k:], order[:k]
        out.append(mean([returns_by_industry[n][t] for n in longs])
                   - mean([returns_by_industry[n][t] for n in shorts]))
    return out


def _compound(rs):
    p = 1.0
    for r in rs:
        p *= 1 + r
    return p - 1


def live_demotion(live_ics, min_months=12):
    """Phase 6 rule: a feature is demoted once it has `min_months` of live IC and its t-stat is below 0.

    Automatic, with no manual override. Returns (demote, t); fewer months than required never demotes.
    """
    if len(live_ics) < min_months:
        return False, None
    t = t_stat(list(live_ics))
    return (t is not None and t < 0), t
