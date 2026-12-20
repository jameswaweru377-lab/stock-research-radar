"""Read-only crosswalk from an identified frozen report to matching replay windows."""
from datetime import date
from decimal import Decimal as D
from hashlib import sha256
import json
from types import SimpleNamespace

from .ewom import t_stat


def _number(x):
    if x is None:
        return None
    if isinstance(x, bool):
        raise ValueError("boolean is not a legacy metric")
    val = D(str(x))
    if not val.is_finite():
        raise ValueError("legacy metric must be finite")
    return val


def _delta(new, old):
    return {k: D(str(v)) - D(str(old[k])) if v is not None and old.get(k) is not None else None
            for k,v in new.items() if k not in ("periods","paired_periods")}


def _trace(crosswalk):
    trace = crosswalk.get("audit_trace")
    if trace is None:
        return {"legacy_truncated_series":None,"legacy_zero_imputations":None}
    if not trace["source"].strip():
        raise ValueError("legacy diagnostic trace requires a source")
    shortened = set()
    for row in trace["truncations"]:
        if date.fromisoformat(row["observed_later_session"]) <= date.fromisoformat(row["inactive_cap"]):
            raise ValueError("truncation evidence needs a mark after the inactive cap")
        shortened.add(row["security_id"])
    zeros = set()
    for row in trace["zero_imputations"]:
        if row["exit_missing"] is not True or _number(row["legacy_return"]) != 0:
            raise ValueError("zero-imputation evidence requires an absent exit and explicit zero")
        zeros.add((row["month"],row["legacy_ticker"]))
    return {"legacy_trace_source":trace["source"],"legacy_truncated_series":len(shortened),
            "legacy_zero_imputations":len(zeros),"legacy_truncated_ids":sorted(shortened),
            "legacy_imputed_zero_keys":sorted(zeros)}


def compare(out, legacy_report, legacy_crosswalk, summary):
    if legacy_report is None and legacy_crosswalk is None:
        return {"status":"legacy_crosswalk_not_supplied"}
    if legacy_report is None or legacy_crosswalk is None:
        raise ValueError("supply both immutable legacy report and the crosswalk")
    old = json.loads(legacy_crosswalk,parse_float=D)
    digest = sha256(legacy_report).hexdigest()
    if old["schema_version"] != 1 or old["report_sha256"] != digest or not old["method"].strip():
        raise ValueError("invalid or different frozen legacy report")
    out["mapping_diagnostics"].update(_trace(old))
    rows = old["periods"]
    windows = [(date.fromisoformat(r["entry"]),date.fromisoformat(r["exit"])) for r in rows]
    if any(a >= b for a,b in windows) or any(a[1] > b[0] for a,b in zip(windows,windows[1:])):
        raise ValueError("invalid, duplicate or out-of-order legacy windows")
    new_windows = [(r["entry"],r["exit"]) for r in out["strict"]["top20"]["periods"]]
    mismatches = [k for k in ("rule_id","mode","price_basis","benchmark_id","cost_model") if old.get(k) != out[k]]
    if not windows or windows != new_windows:
        mismatches.append("windows")
    if old.get("return_definition") != "net-vs-same-window-benchmark":
        mismatches.append("return_definition")
    if old.get("execution") != "captured-open-to-open":
        mismatches.append("execution")
    def past(k):
        result = []
        for row in rows:
            net, benchmark = _number(row.get(k+"_net")), _number(row.get("benchmark"))
            if any(v is not None and v < -1 for v in (net, benchmark)):
                raise ValueError("invalid legacy net or market return")
            result.append(SimpleNamespace(net=net,benchmark=benchmark))
        return summary(result)
    original = {k:past(k) for k in ("top10","top20")}
    ic_values = [_number(r.get("ic")) for r in rows]
    full = bool(rows) and None not in ic_values
    original["ic"] = {"mean":sum(ic_values)/len(ic_values) if full else None,
                      "newey_west_t":t_stat([float(x) for x in ic_values]) if full and len(rows)>=3 else None}
    return {"status":"not_comparable" if mismatches else "aligned_windows","reason":mismatches,
            "legacy": {"method":old["method"],"source_sha256":digest,
                       "crosswalk_sha256":sha256(legacy_crosswalk).hexdigest(),"summary":original,
                       "as_published_verdict":old.get("as_published_verdict")},
            "delta_strict_minus_legacy":None if mismatches else {
                **{k:_delta(out["strict"][k]["summary"],original[k]) for k in ("top10","top20")},
                "ic":_delta({k:out["strict"]["ic"][k] for k in ("mean","newey_west_t")},original["ic"]),
            },
            "delta_stress_minus_legacy":None if mismatches else {
                label:{k:_delta(group[k]["summary"],original[k]) for k in ("top10","top20")}
                for label,group in out["stress"].items()
            }}
