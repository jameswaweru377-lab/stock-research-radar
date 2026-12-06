# Market data key rotation

## One-time signing secret setup

- Before merging the signing-secret change, generate 32 random bytes using a trusted local tool such as `openssl rand -hex 32`. Save the value as the GitHub Actions repository secret `MARKET_STREAM_SIGNING_SECRET`. Keep it separate from the Alpaca credentials.
- When the change reaches `main`, confirm both workflow runs succeed. Both Workers must receive the same signing value. Tickets can fail during the interval between the two updates.

## Rotate Alpaca credentials

1. Generate the new Alpaca key and secret. Record the rotation time and keep the credentials in your password manager.
2. Update both GitHub Actions repository secrets, `ALPACA_API_KEY` and `ALPACA_API_SECRET`. Keep `MARKET_STREAM_SIGNING_SECRET` as is.
3. On the Cloudflare production app Worker `stock-research-radar`, update both Alpaca secrets from the same new pair and deploy the change. The stream deployment workflow updates Alpaca credentials on `radar-market-stream` only. Confirm the production app deployment time and check a fresh REST response.
4. Run **Deploy shared market stream** on `main`. Confirm its BTC/USD smoke test passes. It checks ticket validation and receipt of fresh trades and quotes.
5. If the signing secret also changed, run **Sync market stream signing secret to production app** on `main` and confirm it succeeds. For a signing-only rotation, update the one GitHub signing secret, then run the stream deployment and the app sync in that order.
6. In the signed-in production app, check BTC/USD at 1s and 1m for live streaming without REST fallback. Check AAPL on IEX during the US regular session. Record the workflow links, deployment times and chart statuses.
