"""Optional, private, stateless research service. No brokerage or market-data network access."""
import asyncio
import csv
import hashlib
import hmac
import io
import json
import os
import re
from threading import BoundedSemaphore
from typing import Annotated, Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, ValidationError
from starlette.concurrency import run_in_threadpool
from starlette.requests import ClientDisconnect

from quant.history import HEADER, HistoryError, import_history_text
from quant.walk_forward import EvaluationError, evaluate
from quant.research_cli import report_dict

MAX_REQUEST_BYTES = 512 * 1024
MAX_BARS = 2400
MAX_MEMBERSHIP_ROWS = 500
MAX_READ_SECONDS = 10
# Bound concurrent CPU work within a single-worker process.
_research_slots = BoundedSemaphore(1)

app = FastAPI(title="Stock Research Radar research service", docs_url=None,
              redoc_url=None, openapi_url=None, debug=False)


class ResearchInput(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)
    csv_text: Annotated[str, Field(min_length=1, max_length=440_000)]
    membership_text: Annotated[str, Field(max_length=64_000)] | None = None
    asset: Annotated[str, Field(min_length=1, max_length=25)]
    benchmark: Annotated[str, Field(min_length=1, max_length=25)]
    source: Annotated[str, Field(min_length=1, max_length=250)]
    retrieved_at: Annotated[str, Field(min_length=1, max_length=40)]
    adjustment_method: Literal["split_adjusted_ohlcv", "synthetic_no_corporate_actions"]
    kind: Literal["historical", "synthetic"] = "historical"
    authorized: bool
    confirm_research_only: bool


def _configured_token() -> str | None:
    token = os.environ.get("RADAR_RESEARCH_API_TOKEN", "")
    # Reject placeholder/non-printable credentials; callers must generate a random secret.
    return token if len(token) >= 32 and len(token) <= 256 and token.isascii() and token.isprintable() and not any(c.isspace() for c in token) else None


def _authenticate(request: Request) -> None:
    token = _configured_token()
    if token is None:
        raise HTTPException(status_code=503, detail="Research API is not configured.")
    credentials = request.headers.get("Authorization", "")
    prefix = "Bearer "
    supplied = credentials[len(prefix):] if credentials.startswith(prefix) else ""
    # Compare fixed-length digests, without exposing token values in any response.
    equal = hmac.compare_digest(hashlib.sha256(supplied.encode()).digest(),
                                hashlib.sha256(token.encode()).digest())
    if not equal or not supplied:
        raise HTTPException(status_code=401, detail="Authentication required.",
                            headers={"WWW-Authenticate": "Bearer"})


@app.middleware("http")
async def no_cache(request: Request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store, max-age=0"
    response.headers["X-Content-Type-Options"] = "nosniff"
    return response


@app.get("/health")
def health():
    return {"status": "ok", "mode": "research-only", "liveExecution": False,
            "backtestEnabled": _configured_token() is not None,
            "storage": "none", "marketFeed": "not connected"}


def _unique_pairs(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError("Duplicate JSON property")
        obj[key] = value
    return obj


async def _parse_body(request: Request) -> ResearchInput:
    if request.headers.get("Content-Type", "").split(";", 1)[0].strip().lower() != "application/json":
        raise HTTPException(status_code=415, detail="Use application/json.")
    if request.headers.get("Content-Encoding", "identity").lower() != "identity":
        raise HTTPException(status_code=415, detail="Compressed requests are not accepted.")
    length = request.headers.get("Content-Length")
    if length is not None:
        if not re.fullmatch(r"[0-9]{1,12}", length):
            raise HTTPException(status_code=400, detail="Invalid content length.")
        if int(length) > MAX_REQUEST_BYTES:
            raise HTTPException(status_code=413, detail="Research input exceeds size limit.")
    body = bytearray()
    try:
        async with asyncio.timeout(MAX_READ_SECONDS):
            async for chunk in request.stream():
                if len(body) + len(chunk) > MAX_REQUEST_BYTES:
                    raise HTTPException(status_code=413, detail="Research input exceeds size limit.")
                body.extend(chunk)
    except TimeoutError as exc:
        raise HTTPException(status_code=408, detail="Timed out receiving research input.") from exc
    except ClientDisconnect as exc:
        raise HTTPException(status_code=400, detail="Incomplete research input.") from exc
    try:
        parsed = json.loads(body.decode("utf-8"), object_pairs_hook=_unique_pairs)
        data = ResearchInput.model_validate(parsed)
    except (UnicodeError, ValueError, RecursionError, ValidationError) as exc:
        # Never echo Pydantic input or user CSV fragments in validation errors.
        raise HTTPException(status_code=422, detail="Invalid research input or metadata.") from exc
    if data.authorized is not True or data.confirm_research_only is not True:
        raise HTTPException(status_code=422, detail="Explicit data authorization and research-only confirmation are required.")
    return data


def _validate_csv_bounds(data: ResearchInput) -> None:
    """Reject unbounded literals or rows before Decimal arithmetic or CSV processing."""
    if data.csv_text.count("\n") > MAX_BARS + 1 or any(len(line)>4096 for line in data.csv_text.splitlines()):
        raise HistoryError("CSV input exceeds bounds")
    reader = csv.DictReader(io.StringIO(data.csv_text), strict=True)
    if len(reader.fieldnames or ()) != len(HEADER) or set(reader.fieldnames or ()) != set(HEADER):
        raise HistoryError("Invalid header")
    for index, row in enumerate(reader, 1):
        if index > MAX_BARS or None in row:
            raise HistoryError("CSV input exceeds bounds")
        if not all(isinstance(row[k], str) and re.fullmatch(r"[0-9]{1,8}(?:\.[0-9]{1,12})?", row[k])
                   for k in ("open", "high", "low", "close")):
            raise HistoryError("Invalid or unbounded price input")
        if not isinstance(row["volume"], str) or not re.fullmatch(r"[0-9]{1,14}", row["volume"]):
            raise HistoryError("Invalid or unbounded volume input")
    if data.membership_text is not None:
        rows = data.membership_text.splitlines()
        if len(rows) > MAX_MEMBERSHIP_ROWS + 1 or any(len(line) > 4096 for line in rows):
            raise HistoryError("Membership input exceeds bounds")


def _evaluate(data: ResearchInput) -> dict:
    _validate_csv_bounds(data)
    history = import_history_text(data.csv_text, asset=data.asset, benchmark=data.benchmark,
                                  source=data.source, retrieved_at=data.retrieved_at,
                                  adjustment_method=data.adjustment_method, kind=data.kind,
                                  authorized=data.authorized, membership_text=data.membership_text)
    report = evaluate(history)
    return report_dict(report)


@app.post("/v1/research/walk-forward")
async def walk_forward(request: Request):
    _authenticate(request)
    if not _research_slots.acquire(blocking=False):
        raise HTTPException(status_code=429, detail="Research service busy. Try later.", headers={"Retry-After": "15"})
    try:
        data = await _parse_body(request)
        try:
            report = await run_in_threadpool(_evaluate, data)
        except (HistoryError, EvaluationError, csv.Error, ArithmeticError, ValueError) as exc:
            # Input may contain restricted licensed data. Do not return parser fragments or log bodies.
            raise HTTPException(status_code=422, detail="Historical data or evaluation requirements not satisfied. Verify metadata, matching daily sessions, OHLCV values, and sufficient history.") from exc
        return JSONResponse({"mode": "research-only", "liveExecution": False, "report": report})
    finally:
        _research_slots.release()
