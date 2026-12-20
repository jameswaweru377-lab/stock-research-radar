from copy import deepcopy
from decimal import Decimal as D
import json
import unittest

from quant.ranked_repair import repair


def raw_doc():
    days = ["2025-01-31", "2025-02-03", "2025-02-14", "2025-02-28",
            "2025-03-03", "2025-03-31", "2025-04-01"]
    basis = "USD:split-adjusted:2025-04-01"
    names = [f"id-{i}" for i in range(20)]
    all_ids = names + ["spy"]
    doc = {
        "schema_version": 2, "mode": "synthetic", "rule_id": "ranked-fixture", "implementation_commit":"f"*40,
        "calendar_source":"fixture", "price_basis":basis, "benchmark_id":"spy",
        "evaluated_at":"2025-04-01T22:00:00Z", "slots":20,
        "sessions":[{"session":d,"open_at":d+"T14:30:00Z","close_at":d+"T21:00:00Z"} for d in days],
        "securities":[{"security_id":s,"cik":str(i+1),"share_class":"common","first_session":"2025-01-31",
                       "source":"registry-fixture"} for i,s in enumerate(all_ids)],
        "symbol_history":[],
        "baskets":[{"decision":x,"captured_at":x+"T22:00:00Z","source":"fixture",
                    "holdings":[{"security_id":s,"dollar_volume":"100000000"} for s in names]}
                   for x in ("2025-01-31","2025-02-28","2025-03-31")],
        "marks":[{"security_id":s,"session":d,"kind":"open","basis":basis,"source":"fixture-bars",
                  "available_at":d+"T14:31:00Z","value":v}
                 for s in all_ids for d,v in zip((days[1],days[4],days[6]),("100","110","121"))
                 if (s,d)!=("id-0",days[4])],
        "terminal_proceeds":[],
    }
    return doc


def run(doc):
    return repair(json.dumps(doc).encode())


class RepairedReplayTests(unittest.TestCase):
    def test_unknown_is_not_flat_or_reweighted_and_stress_is_separate(self):
        out=run(raw_doc())
        first=out["strict"]["top20"]["periods"][0]
        self.assertIsNone(first["net"])
        self.assertIsNone(first["gross"])
        self.assertEqual(first["coverage"]["resolved"],19)
        self.assertEqual(first["coverage"]["requested"],20)
        self.assertEqual(first["coverage"]["by_reason"],{"horizon_open_unavailable":1})
        self.assertEqual(out["strict"]["top20"]["coverage"]["unknown"],2)
        self.assertEqual(first["observations"]["id-0"]["value"],None)
        self.assertEqual(out["stress"]["unresolved_minus_30"]["top20"]["periods"][0]["gross"],D(".08"))
        self.assertEqual(out["stress"]["unresolved_minus_100"]["top20"]["periods"][0]["gross"],D(".045"))
        self.assertIsNone(out["strict"]["top20"]["summary"]["net_total"])
        self.assertEqual(out["verdict"],"not_evaluated")

    def test_verified_zero_terminal_and_missing_terminal(self):
        doc=raw_doc()
        doc["securities"][0]["last_session"]="2025-02-14"
        no_terminal=run(doc)["strict"]["top20"]["periods"][0]
        self.assertEqual(no_terminal["observations"]["id-0"]["reason"], "verified_terminal_unavailable")
        doc["terminal_proceeds"].append({"security_id":"id-0","effective_at":"2025-02-14T21:00:00Z",
            "value":"0","basis":doc["price_basis"],"available_at":"2025-02-15T14:00:00Z","source":"verified cancellation fixture"})
        out=run(doc)["strict"]["top20"]["periods"]
        self.assertEqual(out[0]["observations"]["id-0"]["status"],"terminal")
        self.assertEqual(out[0]["observations"]["id-0"]["value"],-1)
        self.assertEqual(out[0]["coverage"]["terminal_verified"],1)
        self.assertEqual(out[1]["observations"]["id-0"]["reason"],"entry_outside_listing")

    def test_ambiguous_ticker_stays_in_denominator_and_rejected_quote_is_audited(self):
        doc=raw_doc()
        selected=doc["baskets"][0]["holdings"][0]
        selected.pop("security_id")
        selected.update(ticker="XYZ",exchange="XNYS")
        for i in (0,1):
            doc["symbol_history"].append({"security_id":f"id-{i}","ticker":"XYZ","exchange":"XNYS",
                "valid_from":"2025-01-31","known_at":"2025-01-31T16:00:00Z","source":"evidence fixture","confidence":"verified"})
        suspect=deepcopy(doc["marks"][0])
        suspect.pop("security_id")
        suspect.update(ticker="XYZ",exchange="XNYS")
        doc["marks"].append(suspect)
        out=run(doc)
        first=out["strict"]["top20"]["periods"][0]
        self.assertEqual(first["coverage"]["requested"],20)
        self.assertIn("ambiguous_security_mapping",first["coverage"]["by_reason"])
        self.assertEqual(out["mapping_diagnostics"]["unmapped_quote_count"],1)

    def test_basis_and_duplicates_are_rejected(self):
        doc=raw_doc()
        next(m for m in doc["marks"] if m["security_id"]=="id-1" and m["session"]=="2025-04-01")["basis"]="USD:raw"
        out=run(doc)
        self.assertEqual(out["strict"]["top20"]["periods"][1]["observations"]["id-1"]["reason"],"incompatible_price_basis")
        doc["marks"].insert(0,deepcopy(doc["marks"][0]))
        with self.assertRaises(ValueError):
            run(doc)

    def test_later_complete_gross_does_not_restore_unknown_carry(self):
        doc=raw_doc()
        # The unknown stock was not selected again, but its earlier outcome still matters for carry.
        doc["baskets"][1]["holdings"].pop(0)
        periods=run(doc)["strict"]["top20"]["periods"]
        self.assertEqual(periods[1]["gross"],D(".095"))
        self.assertIsNone(periods[1]["net"])
        self.assertIsNone(periods[1]["cost"])

class ComparisonTests(unittest.TestCase):
    @staticmethod
    def legacy():
        import hashlib
        frozen = b'{"as-published":true}'
        crosswalk = {
            "schema_version": 1, "method": "frozen-fixture", "report_sha256": hashlib.sha256(frozen).hexdigest(),
            "rule_id": "ranked-fixture", "mode": "synthetic", "benchmark_id": "spy",
            "price_basis": "USD:split-adjusted:2025-04-01", "cost_model":"ranked-weight-change-spy-once-v1", "return_definition": "net-vs-same-window-benchmark", "execution": "captured-open-to-open",
            "periods": [
                {"entry":"2025-02-03","exit":"2025-03-03","top10_net":".08","top20_net":".08","benchmark":".09","ic":".02"},
                {"entry":"2025-03-03","exit":"2025-04-01","top10_net":".10","top20_net":".10","benchmark":".10","ic":".03"},
            ],
            "audit_trace": {
                "source": "identified archived records",
                "truncations":[{"security_id":"active-id","inactive_cap":"2023-02-01","observed_later_session":"2024-02-01"}],
                "zero_imputations":[{"month":"2025-02","legacy_ticker":"XYZ","exit_missing":True,"legacy_return":"0"}]
            },
        }
        return frozen, crosswalk

    def test_comparison_keeps_legacy_and_measured_unknown_separate(self):
        frozen, legacy = self.legacy()
        report = repair(json.dumps(raw_doc()).encode(),legacy_report=frozen,legacy_crosswalk=json.dumps(legacy).encode())
        comp = report["comparison"]
        self.assertEqual(comp["status"],"aligned_windows")
        self.assertIsNone(comp["delta_strict_minus_legacy"]["top20"]["net_total"])
        self.assertIsNotNone(comp["delta_stress_minus_legacy"]["unresolved_minus_30"]["top20"]["net_total"])
        self.assertEqual(report["mapping_diagnostics"]["legacy_truncated_series"],1)
        self.assertEqual(report["mapping_diagnostics"]["legacy_zero_imputations"],1)
        self.assertEqual(frozen,b'{"as-published":true}')

    def test_window_mismatch_and_hash_mismatch_are_not_comparable(self):
        frozen, legacy = self.legacy()
        legacy["periods"][0]["entry"] = "2025-01-31"
        out = repair(json.dumps(raw_doc()).encode(),legacy_report=frozen,legacy_crosswalk=json.dumps(legacy).encode())
        self.assertEqual(out["comparison"]["status"], "not_comparable")
        self.assertIsNone(out["comparison"]["delta_strict_minus_legacy"])
        with self.assertRaises(ValueError):
            repair(json.dumps(raw_doc()).encode(),legacy_report=frozen+b" ",legacy_crosswalk=json.dumps(legacy).encode())

class RecycledReplayTests(unittest.TestCase):
    def test_recycled_quotes_never_fill_the_older_issuers_exit(self):
        doc = raw_doc()
        old = doc["securities"][0]
        old["last_session"] = "2025-02-14"
        doc["securities"].append({"security_id":"successor","cik":"88723","share_class":"common",
                                  "first_session":"2025-02-28","source":"issuer fixture"})
        for sid, start, end in (("id-0","2025-01-31","2025-02-14"),("successor","2025-02-28",None)):
            doc["symbol_history"].append({"security_id":sid,"ticker":"XYZ","exchange":"XNYS","valid_from":start,
                                          "valid_to":end,"known_at":start+"T14:00:00Z","source":"symbol history fixture","confidence":"verified"})
        for b in doc["baskets"]:
            h=b["holdings"][0]
            del h["security_id"]
            h.update(ticker="XYZ",exchange="XNYS")
        doc["marks"]=[m for m in doc["marks"] if m["security_id"]!="id-0"]
        for session, value in (("2025-02-03","100"),("2025-03-03","2"),("2025-04-01","3")):
            doc["marks"].append({"ticker":"XYZ","exchange":"XNYS","basis":doc["price_basis"],"kind":"open","session":session,
                                 "source":"fixture bars","available_at":session+"T14:30:00Z","value":value})
        out = run(doc)
        first, second = out["strict"]["top20"]["periods"]
        self.assertEqual(first["observations"]["id-0"]["reason"],"verified_terminal_unavailable")
        self.assertIsNone(first["observations"]["id-0"]["value"])
        self.assertEqual(second["observations"]["successor"]["value"],D(".5"))
        self.assertIsNone(second["net"])  # prior unknown carry cannot be reconstructed
        self.assertEqual(out["mapping_diagnostics"]["recycled_tickers"][0]["security_ids"],["id-0","successor"])

    def test_separate_symbols_for_same_security_cannot_double_weight(self):
        doc=raw_doc()
        doc["symbol_history"].append({"security_id":"id-0","ticker":"XYZ","exchange":"XNYS","valid_from":"2025-01-31",
            "known_at":"2025-01-31T14:00:00Z","source":"fixture","confidence":"verified"})
        doc["baskets"][0]["holdings"][1]={"ticker":"XYZ","exchange":"XNYS"}
        with self.assertRaisesRegex(ValueError,"duplicate"):
            run(doc)
