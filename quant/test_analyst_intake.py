import unittest

from quant.analyst_intake import validate


class AnalystIntakeTests(unittest.TestCase):
    def test_accepts_normalized_export(self):
        row = dict(source_record_id="1", source_url="https://example.com/record", cik="0000320193",
                   ticker="AAPL", analyst="Analyst Name", firm="Research Firm", published_at="2026-03-01T15:00:00Z")
        self.assertEqual(validate({"source": "licensed-source", "forecasts": [row]}), ("licensed-source", [row]))
        with self.assertRaises(ValueError):
            validate({"source": "licensed-source", "forecasts": [{**row, "content": "not an allowed field"}]})
        with self.assertRaises(ValueError):
            validate({"source": "licensed-source", "forecasts": [row] * 201})
