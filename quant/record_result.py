"""Turn a finished event-test report (phase8-drift/highs/insider.json) into the card text on the Reports page.
Writes src/data/track-results.json, which src/lib/track-record.ts lays over its hand-written rows.
Fixed wording from the numbers only; nothing is invented. Other test types are added by giving them a TESTS entry."""
import argparse, json, os

TESTS = {  # test -> (card name, what an event is, what it is compared with, next-run label)
    "drift": ("After a big good results day", "jumps", "SPY", "Monthly on the 8th; only new months are added."),
    "highs": ("New 52-week highs", "new highs", "the average stock", "Weekly on Sunday; only new days are added."),
    "insider": ("Insider cluster buys", "cluster buys", "the average stock", "Monthly on the 7th; only new months are added."),
}
SURE = {"none": "No edge found", "weak": "Passed in test, forward not yet sure", "supported": "Yes, test and forward", "fell-back": "Worked the other way"}
VERDICT = {"none": "The pass bar was not met, so there is no edge here.", "weak": "It passed in the test years but is not yet sure on new months.",
           "supported": "It passed in the test years and on new months.", "fell-back": "It did worse than the benchmark in both periods."}


def num(x):
    return f"{abs(x):.1f}".replace("-", "") if x is not None else "?"


MIN_T_MONTHS = 24  # below this a t value looks like proof and is not


HOLD_DAYS = {"drift": 20, "highs": 20, "insider": 60}


def t_text(t):
    return "?" if t is None else (f"−{abs(t):.1f}" if t < 0 else f"{t:.1f}")


def part(period, things, bench, days=None):
    """days: holding period of an event test (excess is after costs); None: a monthly list before costs."""
    m = period["monthly"]
    if m["mean"] is None:
        return "too few months to measure"
    side = "ahead of" if m["mean"] > 0 else "behind"
    if days:
        span, note = f"over {days} trading days", f"t {t_text(m['t'])}, after costs"
    else:
        sure = f"t {t_text(m['t'])}" if period.get("n", MIN_T_MONTHS) >= MIN_T_MONTHS else "too few months to judge how sure"
        span, note = "a month", f"{sure}, before costs"
    return f"{side} {bench} by about {num(m['mean'] * 100)}% {span} ({note})"


def card(test, report):
    name, things, bench, nxt = TESTS[test]
    days = HOLD_DAYS[test]
    s, status = report["summary"], report["status"]
    t, f = s["test"], s["forward"]
    result = (f"Run on {report['run_date']}. 2022–2025: {t['events']:,} {things}, {part(t, things, bench, days)}. "
              f"Since Jan 2026 ({f['months']} months, {f['events']:,} {things}): {part(f, things, bench, days)}. {VERDICT[status]}")
    ft, tt = f["monthly"]["t"], t["monthly"]["t"]
    return name, {"result": result, "verdict": status, "sure": f"{SURE[status]} (t {t_text(tt)} in test, {t_text(ft)} forward)", "next": nxt, "recordedAt": report["run_date"]}


def calm_part(g):
    return f"{part({'monthly': g, 'n': g['n']}, '', 'the average stock')} over {g['n']} months"


def calm_card(report):
    gr, status = report["groups"], report["status"]
    verdict = VERDICT[status] if status != "none" else "The top 10% did not beat the average stock in both kinds of market in the test years, so there is no edge shown."
    result = (f"Run on {report['run_date']}. Calm months, 2021–2025: {calm_part(gr['test']['calm'])}. Stressed months: {calm_part(gr['test']['stressed'])}. "
              f"Since Dec 2025, calm: {calm_part(gr['forward']['calm'])}; stressed: {calm_part(gr['forward']['stressed'])}. {verdict}")
    t = lambda p, g: t_text(gr[p][g]["t"]) if gr[p][g]["n"] >= MIN_T_MONTHS else "too few months"
    sure = f"{SURE[status]} (test t {t('test','calm')} calm, {t('test','stressed')} stressed)"
    return "Ranked in calm and stressed markets", {"result": result, "verdict": status, "sure": sure, "next": "Monthly on the 9th; only new months are added.", "recordedAt": report["run_date"]}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("report")
    p.add_argument("--test", required=True, choices=sorted(TESTS) + ["calm"])
    p.add_argument("--out", default="src/data/track-results.json")
    a = p.parse_args()
    with open(a.report) as h:
        report = json.load(h)
        name, row = calm_card(report) if a.test == "calm" else card(a.test, report)
    saved = {}
    if os.path.exists(a.out):
        with open(a.out) as h:
            saved = json.load(h)
    saved[name] = row
    with open(a.out, "w") as h:
        json.dump(saved, h, indent=1, ensure_ascii=False)
        h.write("\n")


if __name__ == "__main__":
    main()
