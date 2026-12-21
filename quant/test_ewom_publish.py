"""Publication receipts: a ranking counts as published only after it reads back, and a retry rewrites nothing."""
from datetime import datetime, timezone
import io
import json
from urllib.error import HTTPError
from urllib.parse import unquote

import pytest

from quant import ewom_publish as p

ACCOUNT, TOKEN = "a" * 32, "t"
NOW = datetime(2026, 12, 3, 7, 40, tzinfo=timezone.utc)


class R2:
    def __init__(self, fail_on=None):
        self.objects, self.writes, self.fail_on = {}, [], fail_on

    def __call__(self, request, timeout):
        key = unquote(request.full_url.split("/objects/")[1])
        if request.get_method() == "PUT":
            if self.fail_on == key:
                raise HTTPError(request.full_url, 500, "boom", {}, None)
            self.objects[key] = request.data
            self.writes.append(key)
            return io.BytesIO(b'{"success":true}')
        if key not in self.objects:
            raise HTTPError(request.full_url, 404, "missing", {}, None)
        return io.BytesIO(self.objects[key])


def report(tmp_path, built="2026-12-03T07:30:00+00:00"):
    path = tmp_path / "ewom-latest.json"
    path.write_text(json.dumps({"asof": "2026-11-30", "month": "2026-11", "generatedAt": built, "code": "abc"}))
    return path


def test_receipt_follows_read_back_and_a_retry_keeps_the_first(tmp_path):
    r2, path = R2(), report(tmp_path)
    first = p.publish(path, ACCOUNT, TOKEN, fetch=r2, now=lambda: NOW)
    digest = first["sha256"]
    assert r2.writes == [f"ewom/versions/2026-11-30/{digest}.json", "ewom/history/2026-11.json",
                         "ewom/latest.json", f"ewom/published/{digest}.json"]
    assert first["publishedAt"] == NOW.isoformat()
    r2.writes.clear()
    again = p.publish(path, ACCOUNT, TOKEN, fetch=r2, now=lambda: NOW.replace(day=4))
    assert again == first and r2.writes == ["ewom/history/2026-11.json", "ewom/latest.json"]


def test_a_new_version_keeps_the_old_one(tmp_path):
    r2 = R2()
    one = p.publish(report(tmp_path), ACCOUNT, TOKEN, fetch=r2, now=lambda: NOW)
    two = p.publish(report(tmp_path, "2026-12-04T07:30:00+00:00"), ACCOUNT, TOKEN, fetch=r2, now=lambda: NOW)
    assert one["sha256"] != two["sha256"]
    assert {one["versionKey"], two["versionKey"]} <= set(r2.objects)


@pytest.mark.parametrize("failing", ["ewom/history/2026-11.json", "ewom/latest.json"])
def test_partial_publication_leaves_no_receipt(tmp_path, failing):
    r2 = R2(fail_on=failing)
    with pytest.raises(HTTPError):
        p.publish(report(tmp_path), ACCOUNT, TOKEN, fetch=r2, now=lambda: NOW)
    assert not [k for k in r2.objects if k.startswith("ewom/published/")]
