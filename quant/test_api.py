"""Research API tests with invented fixtures only; no external services or writes."""
import csv
import io
import json
import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from quant.api import MAX_REQUEST_BYTES, app, _research_slots
from quant.test_history import HEADER, fixture_rows

TEST_TOKEN = "invented-in-memory-test-token-00000000"
AUTH = {"Authorization": f"Bearer {TEST_TOKEN}"}
PATH = "/v1/research/walk-forward"


def example(**changes):
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(HEADER)
    writer.writerows(fixture_rows(500))
    return dict({"csv_text": buf.getvalue(), "asset": "SYN_ASSET", "benchmark": "SYN_BENCH",
                 "source": "invented tests only", "retrieved_at": "2025-01-01T00:00:00Z",
                 "adjustment_method": "synthetic_no_corporate_actions", "kind": "synthetic", "authorized": True,
                 "confirm_research_only": True}, **changes)


class ResearchApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)
        self.env = patch.dict(os.environ, {"RADAR_RESEARCH_API_TOKEN": TEST_TOKEN})
        self.env.start()

    def tearDown(self):
        self.env.stop()
        self.client.close()

    def test_public_health_never_returns_secret_or_live_execution(self):
        response = self.client.get("/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["mode"], "research-only")
        self.assertFalse(response.json()["liveExecution"])
        self.assertTrue(response.json()["backtestEnabled"])
        self.assertNotIn(TEST_TOKEN, response.text)
        self.assertIn("no-store", response.headers["cache-control"])

    def test_unconfigured_endpoint_fails_closed(self):
        with patch.dict(os.environ, {"RADAR_RESEARCH_API_TOKEN": ""}):
            self.assertFalse(self.client.get("/health").json()["backtestEnabled"])
            self.assertEqual(self.client.post(PATH, json=example(), headers=AUTH).status_code, 503)

    def test_wrong_and_missing_token_rejected_before_parsing(self):
        for supplied in ({}, {"Authorization": "Bearer wrong"}):
            response = self.client.post(PATH, content="malformed", headers=supplied)
            self.assertEqual(response.status_code, 401)
            self.assertNotIn(TEST_TOKEN, response.text)

    def test_explicit_user_consent_and_confirmation_required(self):
        for change in ({"authorized": False}, {"confirm_research_only": False}, {"authorized": 1}, {"authorized": "true"}):
            response = self.client.post(PATH, json=example(**change), headers=AUTH)
            self.assertEqual(response.status_code, 422)

    def test_extra_fields_rejected_without_echoing_input(self):
        response = self.client.post(PATH, json=example(brokerage_token="private-input-do-not-echo"), headers=AUTH)
        self.assertEqual(response.status_code, 422)
        self.assertNotIn("private-input-do-not-echo", response.text)
        self.assertEqual(self.client.post(PATH, json=example(csv_path="../../etc/passwd"), headers=AUTH).status_code, 422)

    def test_reject_oversized_and_compressed_inputs(self):
        response = self.client.post(PATH, content=b"x" * (MAX_REQUEST_BYTES + 1), headers={**AUTH, "Content-Type":"application/json"})
        self.assertEqual(response.status_code, 413)
        response = self.client.post(PATH, content=b"compressed", headers={**AUTH, "Content-Type":"application/json", "Content-Encoding":"gzip"})
        self.assertEqual(response.status_code, 415)

    def test_reject_duplicate_json_keys(self):
        raw = json.dumps(example())[:-1] + ',"authorized":true}'
        self.assertEqual(self.client.post(PATH, content=raw, headers={**AUTH, "Content-Type":"application/json"}).status_code, 422)

    def test_reject_unbounded_numeric_literal(self):
        data = example(csv_text="symbol,date,open,high,low,close,volume\nSYN_ASSET,2024-01-02,1e99999999,1,1,1,100\n")
        self.assertEqual(self.client.post(PATH, json=data, headers=AUTH).status_code, 422)

    def test_insufficient_rows_rejected(self):
        data = example(csv_text="symbol,date,open,high,low,close,volume\nSYN_ASSET,2024-01-02,1,1,1,1,100\n")
        self.assertEqual(self.client.post(PATH, json=data, headers=AUTH).status_code, 422)

    def test_busy_service_does_not_start_more_research(self):
        self.assertTrue(_research_slots.acquire(blocking=False))
        try:
            self.assertEqual(self.client.post(PATH, json=example(), headers=AUTH).status_code, 429)
        finally:
            _research_slots.release()

    def test_research_report_remains_synthetic_with_provenance(self):
        response = self.client.post(PATH, json=example(), headers=AUTH)
        self.assertEqual(response.status_code, 200, response.text[:300])
        payload = response.json()
        self.assertEqual(payload["mode"], "research-only")
        self.assertFalse(payload["liveExecution"])
        report = payload["report"]
        self.assertEqual(report["status"], "synthetic")
        self.assertEqual(report["schema_version"], 1)
        self.assertFalse(report["live_execution"])
        self.assertEqual(report["data_label"], "SYNTHETIC DATA ONLY")
        self.assertEqual(report["provenance"]["source"], "invented tests only")
        self.assertFalse(report["research_qualified"])
        self.assertTrue(report["folds"])
        self.assertEqual(report["universe"]["status"], "absent")
        self.assertNotIn(TEST_TOKEN, response.text)
        self.assertIn("no-store", response.headers["cache-control"])

    def test_no_public_docs_or_trading_endpoint(self):
        for path in ("/docs", "/openapi.json", "/orders", "/trade"):
            self.assertEqual(self.client.get(path).status_code, 404)
