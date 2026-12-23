# Android App Step 1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A native Android app on the owner's phone where they sign in with Google, manage their Watchlist, and open a stock page with a touch chart.

**Architecture:** The website's `src/proxy.ts` learns to accept a Supabase bearer token and forwards the request as an ordinary signed-in one, so existing API routes work unchanged. A separate Expo project in `mobile/` calls those routes and reuses pure logic from `src/lib`. It ships as two pull requests: backend first (Tasks 1–2), then the app (Tasks 3–8).

**Tech Stack:** Next.js 16 on Cloudflare Workers, Vitest, Expo SDK 59 with TypeScript and Expo Router, `react-native-svg`, `expo-secure-store`, `@react-native-google-signin/google-signin`, EAS Build.

**Spec:** `docs/superpowers/specs/2026-12-23-android-app-design.md`. Approved mockups: https://claude.ai/artifact/6GyajxaCUxb71huar8R4EP

## Global Constraints

- No new spend. Expo free plan only; if builds run out, wait or build locally. Never upgrade.
- Merging to `main` deploys production. Merge only with the owner's explicit yes and green CI.
- The repo is public. No keystore, service key, session token, owner email or real holdings in Git, logs or screenshots.
- Missing values read `Unavailable`, never zero, and sort last. Every price shows its time.
- USD only in this step. KES arrives with Settings.
- Gains and losses carry an arrow and a sign as well as a colour. Touch targets are at least 44 dp.
- Text uses Schibsted Grotesk and scales with the phone's font size.
- No WebView anywhere.
- Android package name: `app.researchradar.android`. App name: `Radar`.
- `mobile/` has its own `package.json` and lockfile. Install native packages with `npx expo install`.

## Review Focus

1. The access token expires while several requests are in flight: one refresh happens, all requests finish, and the owner stays signed in (Task 4).
2. The phone is offline at launch with a saved session: the app shows an offline message and keeps the session; it does not sign the owner out (Task 4).
3. More than 30 watchlist symbols: prices load for all of them, because the quote route accepts at most 30 per call (Task 6).
4. A stock with no quote, or a price from an older session: the row stays, reads `Unavailable` or shows the older time, and has no invented change (Task 6).
5. A newly listed stock with only a few days of history: longer chart ranges draw what exists; fewer than two points show `Unavailable` instead of a broken line (Task 7).

---

### Task 1: Let the app sign requests with a bearer token

**Files:**
- Modify: `src/proxy.ts`
- Test: `src/proxy.test.ts`
- Modify: `docs/PRIVATE_SITE_AUTH.md` (one paragraph on app requests)

**Interfaces:**
- Consumes: `ownerFor(token)`, `accessCookie`, `noCache` from `src/lib/private-session.ts`.
- Produces: any non-cron `/api/` route accepts `Authorization: Bearer <Supabase access token>`. Failure is JSON `{error}` with 401, or 503 when Supabase is down.

- [ ] **Step 1: Write the failing tests**

In a `describe("app bearer requests")` block, stub `RADAR_PRIVATE_SITE_ENABLED=true`, `RADAR_INVESTMENT_OWNER_ID`, a valid-shaped `SUPABASE_URL` and `SUPABASE_PUBLISHABLE_KEY`, and global `fetch` to answer `/auth/v1/user`. `forwarded(name)` reads the `x-middleware-request-<name>` response header.

```ts
it("forwards a verified owner as a same-origin signed-in request", async () => {
  // headers: Bearer a.b.c, Cookie "other=1; <accessCookie>=x.y.z", Origin https://evil.test, Sec-Fetch-Site cross-site
  expect(response.headers.get("x-middleware-next")).toBe("1");
  expect(forwarded("cookie")).toBe(`${accessCookie}=a.b.c`);
  expect(forwarded("origin")).toBe("https://stock-research-radar.jameswaweru377.workers.dev");
  expect(forwarded("sec-fetch-site")).toBeNull();
  expect(forwarded("authorization")).toBeNull();
});
it("refuses a bad bearer token even with a valid owner cookie", ...)   // 401 JSON, no Location, no Set-Cookie
it("refuses a verified user who is not the owner", ...)                // 401
it("refuses a malformed bearer value without calling Supabase", ...)   // 401, fetch not called
it("answers 503 when Supabase is unavailable", ...)                    // 503, no Set-Cookie
it("ignores bearer tokens on pages", ...)                              // "/" still redirects to /login
```

- [ ] **Step 2: Run** `npx vitest run src/proxy.test.ts`. Expected: the new tests fail; the existing ones pass.

- [ ] **Step 3: Implement the branch in `proxy()`**

Place it after the cron, `bearerJob` and health checks and before any cookie is read. It applies when the path starts with `/api/` and `Authorization` starts with `Bearer `. On success, copy the request headers, set `cookie` to only the access cookie, set `origin` to `request.nextUrl.origin`, delete `sec-fetch-site` and `authorization`, and forward with `NextResponse.next({request:{headers}})`. This branch always returns; it never falls through to the cookie path, and it never sets or clears cookies.

- [ ] **Step 4: Run** `npx vitest run src/proxy.test.ts src/lib/private-session.test.ts`. Expected: PASS.

- [ ] **Step 5: Document and commit** as `feat: accept app sign-in tokens on private APIs`.

---

### Task 2: Stock details for the app, then release the backend

**Files:**
- Create: `src/app/api/app/stocks/[symbol]/route.ts`
- Test: `src/app/api/app/stocks/[symbol]/route.test.ts`

**Interfaces:**
- Consumes: `readListingDetails(symbol)`, `readQualityRank(symbol)`, `uniqueRequestCookie`, `marketReadOriginAllowed`, `ownerFor`, `privateEnabled`.
- Produces: `GET /api/app/stocks/NVDA` returning

```ts
type AppStock = {
  symbol: string; name: string; sector: string | null; marketCap: number | null; marketCapAsOf: string | null;
  session: string | null;
  quality: { asof: string; score: number | null; stocks: number; pe: number | null; revenueGrowth: number | null } | null;
};
```

- [ ] **Step 1: Write the failing tests:** 403 when the site is not private or the origin is foreign; 401 without an owner; 400 for `/api/app/stocks/not$valid`; 404 when the lookup succeeds but has no such listing; 503 when the lookup itself returns null; 200 with the exact shape above; `quality: null` when the rank is missing; every response has `Cache-Control: private, no-store`.
- [ ] **Step 2: Run** `npx vitest run src/app/api/app`. Expected: FAIL, module not found.
- [ ] **Step 3: Implement `GET(request, {params})`.** Values come straight from the readers: `raw.pe` and `raw.revenue_growth` map to `pe` and `revenueGrowth`. No new calculations.
- [ ] **Step 4: Run every CI check:** `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`, `node scripts/check-migration-names.mjs`, `python -m pytest quant -q`. Expected: all pass.
- [ ] **Step 5: Commit** as `feat: add stock details for the app`, then open the backend pull request.
- [ ] **Step 6: Owner gate.** Ask the owner to approve the merge. After deployment, confirm that website sign-in and Watchlist still work, and that `curl -H "Authorization: Bearer a.b.c" <site>/api/account?view=watchlist` answers 401 without a redirect.

---

### Task 3: App project, theme and safe sharing of website logic

**Files:**
- Create: `mobile/` from `npx create-expo-app@latest mobile --template blank-typescript`, pinned to SDK 59, plus Expo Router
- Create: `mobile/app.json`, `mobile/eas.json`, `mobile/metro.config.js`, `mobile/tsconfig.json`, `mobile/vitest.config.ts`
- Create: `mobile/src/theme.ts`, `mobile/src/shared.test.ts`, `mobile/app/_layout.tsx`
- Create: `.github/workflows/mobile.yml`
- Modify: `eslint.config.mjs` (ignore `mobile/**`), `vitest.config.ts` (exclude `mobile/**`, keeping Vitest's defaults), `.gitignore` (`mobile/.expo/`, `mobile/android/`, `mobile/ios/`, `*.jks`, `*.keystore`)

**Interfaces:**
- Produces: `useTheme(): Theme` with keys `bg, panel, surface, ink, sub, line, up, down, action, actionInk`; `kindColors: Record<BusinessKind, {fill: string; ink: string}>`; the import alias `@radar/*` for `../src/lib/*`.

- [ ] **Step 1: Create the project.** Metro watches `../src/lib` in addition to its defaults. `eas.json` has `development` (development client, APK) and `preview` (internal, APK) profiles. Load Schibsted Grotesk 400–800 from `@expo-google-fonts/schibsted-grotesk`; the website's WOFF2 file is not used.
- [ ] **Step 2: Write `shared.test.ts`.** It starts from every `@radar/` import in `mobile/`, follows runtime imports through `src/lib`, ignores `import type`, and fails if any reached file imports `next`, `react` or `node:`, is named `*.server.ts`, or uses `window`, `document`, `localStorage` or `process.env`. Include a fixture that must fail, so the check is known to work.
- [ ] **Step 3: Write `theme.ts`.** Dark and light values come from `src/app/trading-terminal.css`, and business colours from section 1 of `src/app/design.css`, including the dark-mode `make` colour. Follow the phone's light or dark setting. Test that text on every business colour and on both backgrounds has at least 4.5:1 contrast.
- [ ] **Step 4: Add the CI job** for changes to `mobile/**`, `src/lib/**` or its own file: Node 24, `npm ci`, `npx tsc --noEmit`, `npx expo lint`, `npx vitest run`, `npx expo export --platform android`. Pin actions to the same commit hashes as `ci.yml`.
- [ ] **Step 5: Verify.** Run those commands in `mobile/`, then `npm run lint`, `npm test` and `npm run typecheck` at the root. Expected: all pass, and root tests do not pick up `mobile/`.
- [ ] **Step 6: Commit** as `feat(mobile): start the Android app`.

---

### Task 4: Sign-in session

**Files:**
- Create: `mobile/src/session.ts`, `mobile/src/google.ts`, `mobile/src/config.ts`, `mobile/app/sign-in.tsx`
- Test: `mobile/src/session.test.ts`

**Interfaces:**
- Produces:

```ts
type Store = { get(): Promise<string | null>; set(v: string): Promise<void>; clear(): Promise<void> };
class SignedOut extends Error {}   // the owner must sign in again
class Offline extends Error {}     // temporary; keep the session
createSession(deps: { store: Store; fetch: typeof fetch; now: () => number; url: string; key: string }): {
  signIn(googleIdToken: string): Promise<void>;
  accessToken(force?: boolean): Promise<string>;
  signOut(): Promise<void>;
  hasSession(): Promise<boolean>;
}
googleIdToken(): Promise<string | null>   // null when the owner cancels
```

Only the refresh token is saved, in `expo-secure-store`; the access token stays in memory. This avoids SecureStore's 2048-byte limit and needs no Supabase library. `config.ts` holds three public identifiers: Supabase URL, Supabase publishable key and Google **web** client ID. The app fails at launch with a clear message if any is empty.

- [ ] **Step 1: Write the failing tests**
  - `signIn` posts `{provider:"google", id_token}` to `/auth/v1/token?grant_type=id_token` with the `apikey` header, and saves only the refresh token.
  - `accessToken` reuses the token until 60 seconds before expiry, then posts to `/auth/v1/token?grant_type=refresh_token`.
  - Five simultaneous `accessToken()` calls with an expired token cause exactly one refresh, and all receive the new token.
  - The rotated refresh token is saved before `accessToken` resolves.
  - A network failure, 429 or 5xx throws `Offline`, and the stored token is unchanged.
  - A 400 or 401 on refresh clears the store and throws `SignedOut`.
  - `signOut` posts to `/auth/v1/logout?scope=local` and clears the phone even if that call fails.
- [ ] **Step 2: Run** `npx vitest run src/session.test.ts` in `mobile/`. Expected: FAIL.
- [ ] **Step 3: Implement `session.ts`** with no React Native imports, holding one shared promise for a refresh in progress. Then implement `google.ts` with the installed library's Android sign-in method.
- [ ] **Step 4: Build the sign-in screen** from the approved mockup. Cancelling shows nothing. A Google account that is not the owner is signed out again and sees: `This Google account is not authorised for Radar.` Being offline shows: `No connection. Try again.`
- [ ] **Step 5: Run the tests and type check.** Expected: PASS. Commit as `feat(mobile): sign in with Google`.

---

### Task 5: Calling the website's APIs

**Files:**
- Create: `mobile/src/api.ts`
- Test: `mobile/src/api.test.ts`

**Interfaces:**
- Consumes: `accessToken`, `SignedOut` and `Offline` from Task 4; the `AppStock` shape from Task 2.
- Produces:

```ts
type Watchlist = { accountId: string; symbols: string[]; volatileSymbols: string[] };
type Bar = { timestamp: string; close: number };
type Headline = { id: string; headline: string; publishedAt: string; source: string; url: string | null };
createApi(session, fetch): {
  watchlist(): Promise<Watchlist>;
  changeWatchlist(accountId: string, change:
    { action: "watchlist-add" | "watchlist-remove"; symbol: string } |
    { action: "watchlist-set-category"; symbol: string; category: "normal" | "volatile" }): Promise<Watchlist>;
  quotes(symbols: string[]): Promise<{ live: Record<string, unknown>; completed: Record<string, DisplayQuote>; companies: Record<string, { name: string; sector: string | null }> }>;
  stock(symbol: string): Promise<AppStock>;
  history(symbol: string, kind: "daily" | "intraday"): Promise<Bar[]>;
  news(symbol: string): Promise<Headline[]>;
}
```

| Method | Route |
|---|---|
| `watchlist`, `changeWatchlist` | `GET /api/account?view=watchlist`, `POST /api/account` |
| `quotes` | `/api/market/quotes` and `/api/market/display-quotes` |
| `stock` | `/api/app/stocks/[symbol]` |
| `history` | `/api/market/overview-history?symbol=&kind=` |
| `news` | `/api/market/symbol-news?symbol=` |

- [ ] **Step 1: Write the failing tests**
  - Every request sends the bearer token and uses `credentials: "omit"`.
  - A 401 forces one refresh and one retry; a second 401 throws `SignedOut`.
  - `quotes` with 65 symbols makes three calls to each quote route. If one batch fails, the others are still returned.
  - A response with missing or wrongly typed fields is rejected, not passed to a screen.
  - `news` drops links that are not `https:`.
  - Requests stop after 15 seconds and throw `Offline`.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement `createApi`.** The site address is the production Worker URL.
- [ ] **Step 4: Run them again.** Expected: PASS. Commit as `feat(mobile): connect to the Radar backend`.

---

### Task 6: Watchlist

**Files:**
- Create: `mobile/src/price.ts`, `mobile/src/use-refresh.ts`
- Create: `mobile/src/ui/StockRow.tsx`, `mobile/src/ui/Move.tsx`, `mobile/src/ui/Segmented.tsx`, `mobile/src/ui/States.tsx`
- Create: `mobile/app/(tabs)/_layout.tsx`, `mobile/app/(tabs)/watchlist.tsx`
- Test: `mobile/src/price.test.ts`

**Interfaces:**
- Consumes: `createApi` from Task 5; `currentSessionQuote`, `lastCloseQuote`, `watchMoveWithClose`, `watchMoveWindow`, `businessKind` and `shortCompanyName` through `@radar/`.
- Produces:

```ts
type Price = { price: number | null; changePercent: number | null; asOf: string | null; current: boolean };
readPrice(symbol: string, live: unknown, completed: DisplayQuote | undefined, now: Date): Price;
sortByChange<T extends { price: Price }>(rows: T[]): T[];          // biggest gain first, missing last
useRefresh(load: () => Promise<void>, everyMs: number): { refreshing: boolean; refresh(): void };
```

- [ ] **Step 1: Write the failing `price` tests** with fixed clocks: during regular hours; before hours, showing the last full session's move; a weekend; no quote at all; a quote older than seven days; a completed price with no live quote; missing changes sorted last. Where the website has a test for the same case, use the same input and expect the same figures.
- [ ] **Step 2: Run them.** Expected: FAIL. **Implement**, combining the shared functions in the order the website's Watchlist does. **Run again.** Expected: PASS.
- [ ] **Step 3: Build the screen** from the mockup: Normal and Volatile, rows, pull to refresh. Prices refresh every 10 minutes, like the website, and only while the app is open and this screen is showing. This step has one tab; do not show buttons for tabs that do not exist yet.
- [ ] **Step 4: Add changes.** A long press opens a menu with `Move to Volatile` or `Move to Normal`, and `Remove`. TalkBack users get the same actions. An `Add stock` button accepts a ticker, checked with `normalizeSymbol`; full search comes in step 2. The list changes only after the server confirms. A failure shows the server's message and leaves the list as it was.
- [ ] **Step 5: Cover each state:** loading; empty (`You have not saved any stocks yet.`); offline, keeping prices already on screen with their time; and signed out, which returns to sign-in.
- [ ] **Step 6: Run** the tests, type check and lint. Expected: PASS. Commit as `feat(mobile): add the watchlist`.

---

### Task 7: Stock page and touch chart

**Files:**
- Create: `mobile/src/chart.ts`, `mobile/src/ui/PriceChart.tsx`, `mobile/app/stocks/[symbol].tsx`
- Test: `mobile/src/chart.test.ts`

**Interfaces:**
- Consumes: `stock`, `history`, `news`, `quotes` and `changeWatchlist` from Task 5; `readPrice` from Task 6.
- Produces:

```ts
type Range = "1D" | "1W" | "6M" | "1Y" | "5Y";
barsFor(range: Range, daily: Bar[], intraday: Bar[]): Bar[];
thin(bars: Bar[], max: number): Bar[];                 // keeps first, last, highest and lowest
points(bars: Bar[], width: number, height: number): { x: number; y: number }[];
nearest(x: number, width: number, count: number): number;   // clamped to 0..count-1
rangeChange(bars: Bar[]): number | null;
```

- [ ] **Step 1: Write the failing tests**
  - `1W` is the last five trading days plus the close before them; `6M`, `1Y` and `5Y` go by calendar date from the last bar.
  - A stock with eight daily bars returns those eight for `5Y`.
  - `rangeChange` is `null` for fewer than two bars.
  - A flat price gives a centred line, with no `NaN`.
  - `thin` never drops the first, last, highest or lowest bar.
  - `nearest` clamps a finger dragged past either edge.
- [ ] **Step 2: Run them.** Expected: FAIL. **Implement. Run again.** Expected: PASS.
- [ ] **Step 3: Build `PriceChart`** with `react-native-svg` and at most 180 points. Dragging a finger shows that point's price and date, and lifting it returns to the latest. Horizontal drags move the chart marker; vertical drags scroll the page. It has a spoken summary: company, range, change, highest and lowest.
- [ ] **Step 4: Build the page** from the mockup, in the stock's business colour: back, star, price with its time, chart, key numbers and up to five headlines that open outside the app. Key numbers are company value, price to earnings and sales growth. `Next results` waits for step 2, because this route has no source for it.
- [ ] **Step 5: Load sections separately.** A failure in news, key numbers or the chart shows `Unavailable` there with a retry, and the rest of the page stays.
- [ ] **Step 6: Run** the tests, type check, lint and `npx expo export --platform android`. Expected: PASS. Commit as `feat(mobile): add the stock page and chart`.

---

### Task 8: Install on the owner's phone and decide

**Files:**
- Create: `docs/ANDROID_APP.md` (setup, building, installing, signing-key backup)
- Modify: `mobile/src/config.ts`

- [ ] **Step 1: Owner setup.** Give the owner these steps one at a time. They sign in and type any passwords themselves; no secret goes into chat.
  1. Create a free Expo account, then run `npx eas-cli@latest login` and `init` in `mobile/`.
  2. Run `npx eas-cli@latest credentials --platform android` to create the signing key. Note its SHA-1 and save a backup of the key outside the repo.
  3. In the Google Cloud project already used for website sign-in, create an Android client with that SHA-1 and package `app.researchradar.android`.
  4. In Supabase, add the new client ID to the Google provider and keep the existing web client first. Leave `Skip nonce check` off; if sign-in then fails on the nonce, stop and discuss it instead of switching it on.
  5. Put the three public identifiers in `config.ts`.
- [ ] **Step 2: Check Google's current developer-verification rules** for Kenya at https://developer.android.com/developer-verification and record the install route in `docs/ANDROID_APP.md`.
- [ ] **Step 3: Build** with `npx eas-cli@latest build --platform android --profile preview`, and install the APK.
- [ ] **Step 4: Check on the phone**
  - The owner can sign in; a second Google account is refused.
  - Close the app, wait over an hour, and reopen it: still signed in.
  - Watchlist symbols, prices and changes match the website at the same moment.
  - A stock added on the phone appears on the website, and the reverse.
  - Nairobi and New York times are right, which confirms the phone's time-zone support.
  - Aeroplane mode at launch and in use shows the offline message and does not sign out.
  - The chart follows a finger smoothly and the page still scrolls.
  - Largest system font, TalkBack, dark mode and light mode are all usable.
- [ ] **Step 5: Record the results** in `docs/ANDROID_APP.md`, including anything that failed. Open the app pull request; merge only with the owner's yes.
- [ ] **Step 6: Stop.** The owner decides whether it feels right before step 2 (Today, Markets and Search) is planned.
