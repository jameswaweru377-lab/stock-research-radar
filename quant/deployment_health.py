"""Portable container health check. Calls only the local service, without credentials."""
import json
import os
import sys
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def healthy() -> bool:
    try:
        port = int(os.environ.get("PORT", "8000"))
        if not 1 <= port <= 65535:
            return False
        opener = build_opener(ProxyHandler({}), NoRedirects())
        request = Request(f"http://127.0.0.1:{port}/health", headers={"Accept": "application/json"})
        with opener.open(request, timeout=2) as response:
            if response.status != 200 or response.geturl() != request.full_url:
                return False
            body = response.read(4097)
        if len(body) > 4096:
            return False
        report = json.loads(body)
        return (isinstance(report, dict) and report.get("status") == "ok"
                and report.get("mode") == "research-only"
                and report.get("liveExecution") is False)
    except (OSError, ValueError):
        return False


if __name__ == "__main__":
    sys.exit(0 if healthy() else 1)
