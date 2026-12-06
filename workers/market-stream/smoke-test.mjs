import { webcrypto } from "node:crypto";

const secret = process.env.MARKET_STREAM_SIGNING_SECRET;
if (!secret) throw new Error("MARKET_STREAM_SIGNING_SECRET is required for the signed stream smoke test.");
if (typeof WebSocket !== "function") throw new Error("Node 24 WebSocket support is required.");

const endpoint = new URL(
  process.env.MARKET_STREAM_WORKER_URL ??
    "https://radar-market-stream.jameswaweru377.workers.dev/connect",
);
if (endpoint.protocol === "https:") endpoint.protocol = "wss:";
if (endpoint.protocol === "http:") endpoint.protocol = "ws:";
if (endpoint.protocol !== "wss:" && endpoint.protocol !== "ws:") {
  throw new Error("MARKET_STREAM_WORKER_URL must use https:, http:, wss:, or ws:.");
}
if (endpoint.pathname === "/") endpoint.pathname = "/connect";

const healthUrl = new URL(endpoint);
healthUrl.protocol = endpoint.protocol === "wss:" ? "https:" : "http:";
healthUrl.pathname = "/health";
healthUrl.search = "";
healthUrl.hash = "";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function verifyHealth() {
  let lastError;
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      const response = await fetch(healthUrl, {
        cache: "no-store",
        signal: AbortSignal.timeout(8_000),
      });
      const health = await response.json();
      if (
        !response.ok ||
        health.status !== "ok" ||
        health.service !== "shared-market-stream" ||
        health.cryptoFeed !== "Alpaca US crypto"
      ) {
        throw new Error("Worker health response did not confirm crypto stream support.");
      }
      console.log("Worker health check passed. Crypto feed is configured.");
      return;
    } catch (error) {
      lastError = error;
      if (attempt < 5) await sleep(2_000);
    }
  }
  throw new Error(
    "Worker health check failed: " +
      (lastError instanceof Error ? lastError.message : "unknown error"),
  );
}

async function signedTicket(symbol, signingSecret = secret) {
  const payload = Buffer.from(
    JSON.stringify({
      sub: "github-actions-crypto-stream-smoke",
      symbol,
      exp: Date.now() + 90_000,
    }),
  ).toString("base64url");
  const key = await webcrypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(signingSecret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = Buffer.from(
    await webcrypto.subtle.sign(
      "HMAC",
      key,
      new TextEncoder().encode(payload),
    ),
  ).toString("base64url");
  return payload + "." + signature;
}

async function verifyTicketValidation() {
  const symbol = "BTC/USD";
  const validationUrl = new URL(healthUrl);
  validationUrl.pathname = "/validate-ticket";
  const ticket = await signedTicket(symbol);
  const response = await fetch(validationUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ ticket }),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  const validation = await response.json();
  if (!response.ok || validation.ok !== true || validation.symbol !== symbol) {
    throw new Error("Worker rejected a correctly signed BTC/USD stream ticket.");
  }

  const wrongSecretTicket = await signedTicket(symbol, secret + "-mismatch");
  const rejected = await fetch(validationUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ ticket: wrongSecretTicket }),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (rejected.status !== 401) {
    throw new Error("Worker did not reject a ticket signed with a different secret.");
  }

  console.log("Worker accepted the valid HMAC ticket and rejected a mismatched signing secret.");
  return ticket;
}

async function verifyLiveSocket(ticket) {
  const symbol = "BTC/USD";
  const url = new URL(endpoint);
  url.searchParams.set("ticket", ticket);
  const socket = new WebSocket(url);
  await new Promise((resolve, reject) => {
    let ready = false;
    let seenQuote = false;
    let seenTrade = false;
    let finished = false;
    let qualified = false;
    const started = Date.now();
    const timeout = setTimeout(
      () => { if (!qualified) finish(new Error("No authenticated fresh BTC/USD quote or trade within 45 seconds.")); },
      45_000,
    );

    const tradeTimeout = setTimeout(() => {
      console.warn("WARNING: no fresh BTC/USD trade within five minutes; candle aggregation not verified.");
      finish(qualified ? undefined : new Error("No qualified live event."));
    }, 300_000);
    function finish(error) {
      if (finished) return;
      finished = true;
      clearTimeout(timeout);
      clearTimeout(tradeTimeout);
      try {
        socket.close(1000, "production smoke test complete");
      } catch {
        // The socket may still be in its connecting state.
      }
      if (error) reject(error);
      else resolve();
    }

    socket.addEventListener("open", () => {
      console.log("WebSocket handshake completed.");
    });

    socket.addEventListener("message", (event) => {
      let message;
      try {
        message = JSON.parse(String(event.data));
      } catch {
        return;
      }

      if (message.type === "stream-error") {
        finish(
          new Error(
            typeof message.reason === "string"
              ? message.reason
              : "The market stream returned an unspecified error.",
          ),
        );
        return;
      }

      if (message.type === "ready") {
        if (message.symbol !== symbol || message.feed !== "Alpaca US crypto") {
          finish(new Error("The Worker acknowledged the wrong symbol or data feed."));
          return;
        }
        ready = true;
        console.log("Alpaca acknowledged BTC/USD trade and quote subscriptions.");
        return;
      }

      if (ready && message.type === "quote") {
        const quote = message.data;
        const age = quote && typeof quote.t === "string" ? Date.now() - Date.parse(quote.t) : Infinity;
        if (
          Number.isFinite(age) &&
          age >= -5_000 &&
          age <= 30_000 &&
          Number.isFinite(quote.bp) &&
          Number.isFinite(quote.ap) &&
          quote.bp > 0 &&
          quote.ap >= quote.bp
        ) {
          if (!seenQuote) console.log("Received a fresh live BTC/USD quote event.");
          seenQuote = true;
        }
      }

      if (ready && message.type === "trade") {
        const trade = message.data;
        const age = trade && typeof trade.t === "string" ? Date.now() - Date.parse(trade.t) : Infinity;
        if (
          Number.isFinite(age) &&
          age >= -5_000 &&
          age <= 30_000 &&
          Number.isFinite(trade.p) &&
          Number.isFinite(trade.s) &&
          trade.p > 0 &&
          trade.s > 0
        ) {
          if (!seenTrade) console.log("Received a fresh live BTC/USD trade event for candle aggregation.");
          seenTrade = true;
        }
      }

      if (!qualified && ready && (seenQuote || seenTrade) && Date.now() - started <= 45_000) {
        qualified = true;
        console.log("PASS: authenticated fresh quote or trade within 45 seconds.");
      }
      if (qualified && seenTrade) {
        console.log("Fresh trade received; candle input verified.");
        finish();
      }
    });

    socket.addEventListener("error", () => {
      finish(new Error("The Worker WebSocket handshake or transport failed."));
    });

    socket.addEventListener("close", (event) => {
      if (!finished) {
        finish(
          new Error(
            "The Worker WebSocket closed before live data arrived (code " +
              event.code +
              (event.reason ? ": " + event.reason : "") +
              ").",
          ),
        );
      }
    });
  });
}

await verifyHealth();
await verifyTicketValidation();

let lastError;
for (let attempt = 1; attempt <= 2; attempt += 1) {
  try {
    await verifyLiveSocket(await signedTicket("BTC/USD"));
    console.log("PASS: shared crypto WebSocket is delivering live market data.");
    process.exitCode = 0;
    lastError = undefined;
    break;
  } catch (error) {
    lastError = error;
    console.error(
      "Live stream attempt " +
        attempt +
        " failed: " +
        (error instanceof Error ? error.message : "unknown error"),
    );
    if (attempt < 2) await sleep(3_000);
  }
}

if (lastError) throw lastError;
