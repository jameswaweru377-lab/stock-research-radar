# Radar for Android: design

Status: the owner approved the look on 2026-12-23. Covers what is built and why.

## Why

The owner wants Research Radar as a real Android app: its own icon, native screens, menus and gestures, with nothing that looks or behaves like a website in a browser. The website keeps running and stays the place for deep research.

## Goals

- A React Native app, installed on the owner's phone from an APK.
- Five tabs: Today, Markets, Search, Watchlist, Portfolio.
- Google sign-in, fingerprint unlock, alerts that open the right stock, dark mode, USD/KES.
- One backend. The app uses the existing Cloudflare Worker, Supabase database and scheduled jobs.
- No new spend, as `AGENTS.md` requires.

## Not in the first version

- Play Store listing, iPhone app, tablets, home-screen widgets.
- Strategy Lab, backtests, Reports, Calendar, Screener, paper trading. They stay on the website.
- Editing holdings on the phone. The website's import and correction tools remain the only editor.
- Offline research. Without a connection the app says so.
- Over-the-air updates. A new version means installing a new APK.

## What would make this a failure

- Any screen that is a web page in a wrapper.
- Old prices presented as live, or missing data shown as zero.
- Anyone other than the owner reaching data, or the website's existing protections getting weaker.
- Website regressions caused by app work.

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| Install the website, or wrap it in an Android shell | Least work, but still runs through Chrome | Rejected by the owner: no app feel |
| Flutter | Good native feel, but Dart cannot reuse the TypeScript logic | Not chosen |
| **React Native with Expo** | Native screens and shared TypeScript logic. Screens and charts must be rebuilt | **Chosen by the owner** |

## The app

| Tab | Shows | Data |
|---|---|---|
| Today | Market status and countdown, watchlist movers, strong companies that rose or fell | New `/api/app/today`, plus existing quotes |
| Markets | Gainers, losers, Ranked | Existing `/api/market-movers`, new `/api/app/ranked` |
| Search | Find a stock and open its page | Existing `/api/market/stock-search` |
| Watchlist | Normal and volatile lists; add, remove, change category; prices | Existing `/api/account` watchlist actions and the website's quote source |
| Portfolio | My Holdings: latest snapshot, values, market moves, totals | New `/api/account/holdings`, existing `/api/market/portfolio-delayed` |

**Stock page**, opened from any tab: price and session, a touch chart with range choices, key numbers, news and an add-to-watchlist button. It uses the existing chart and news routes, plus new `/api/app/stocks/[symbol]` for listing details and quality rank.

**Settings**, opened from the header: theme, currency, alerts, fingerprint lock, sign out.

Rules on every screen:

- Prices show their time and status, using the website's wording. Missing values read `Unavailable` and sort last.
- USD is the default. KES uses the existing sourced rate and is unavailable when the rate is.
- Each screen has loading, empty, offline and error states, and pull to refresh.
- Text scales with the phone's font size, controls work with TalkBack, and colour is never the only sign of a gain or loss.
- Prices refresh only while the app is open and the screen is visible, no faster than the website does it.

## The look

Approved mockups: https://claude.ai/artifact/6GyajxaCUxb71huar8R4EP (private to the owner; all figures are samples).

- The website's palette, Schibsted Grotesk typeface, flat city shapes and business colours (`src/app/trading-terminal.css`, `src/app/design.css`, `src/lib/business-color.ts`).
- Today's banner follows New York: night sky when closed, day sky when open, with the trading day in Nairobi time below.
- A stock keeps its business colour everywhere, and its page opens in that colour with the chart drawn on it.
- The active tab is a yellow pill. Dark is shown first; light uses the website's light palette.
- Gains and losses always carry an arrow and a sign as well as a colour.
- Not drawn yet: fingerprint lock, settings, loading and no-connection screens. They follow the same rules and are shown to the owner before they are built.

## Backend changes

### 1. App sign-in

The app shows Android's Google account picker, exchanges the Google ID token with Supabase, and receives the same kind of session the website uses.

About 35 server files read the session from a browser cookie. Rather than change each one, `src/proxy.ts` gains one path for the app:

1. It applies only to `/api/` requests carrying `Authorization: Bearer <Supabase access token>`. The existing cron and 64-character job tokens keep their current handling.
2. It verifies the token with the existing `ownerFor` check.
3. If valid, it discards any incoming cookies and forwards the request with the session cookie set and `Origin` set to the site's own origin. Existing routes then work unchanged, including their own owner checks.
4. If invalid, it answers 401 as JSON. It never redirects to the login page and never falls back to a cookie. If Supabase is unavailable it answers 503.

This does not weaken the cross-site protection: a browser never attaches a bearer token by itself, and a request without one follows today's path.

The app keeps its session in Android's encrypted storage, never in plain storage or logs. It refreshes directly with Supabase. Signing out ends the app's session only, not the website's.

### 2. New read-only routes

`/api/app/today`, `/api/app/ranked` and `/api/app/stocks/[symbol]` return as JSON what those web pages already load on the server. They call the same reader functions, contain no new calculations, check the owner and are never cached publicly.

### 3. Saving My Holdings to the account

Today holdings exist only in one browser. The owner has approved storing them in their Supabase account.

- **Table:** `radar_holdings_snapshots`, one row per user and day, holding that day's rows, removed-holding keys and an updated time. It follows the watchlist table's owner-only row-level security. The migration takes the next free number.
- **Route:** `/api/account/holdings` reads the history and saves one day. It uses the validation and limits in `src/lib/personal-holdings.ts` (100 rows a day, 365 days).
- **Moving existing data:** the website offers **Save holdings to my account**, stating what will be stored. Nothing uploads without that click. The browser copy is kept, and the save is confirmed by reading it back.
- **Conflicts:** if the account and browser differ, the website shows both dates and totals and asks which to keep. It never merges silently. A save based on an outdated copy is refused.
- **Deleting:** the website can delete the account copy.
- After the move, the account is the source and the website writes there first.

### 4. Android alerts

The existing alert engine still decides what to send, including quiet hours and the daily cap. Phone delivery gains a second route next to browser push.

- The app registers its Firebase device token only after the owner turns alerts on. Tokens are stored with the same encryption, four-device limit, 30-day renewal and removal of dead devices as browser subscriptions.
- The Worker sends directly to Firebase Cloud Messaging. Its service-account key is a Worker secret, never in Git.
- A tap may open only the paths the service worker already allows: notifications, market analysis and stock pages. The app maps the first two to its alert list and Markets tab.
- One claimed alert counts once against the cap, whichever routes deliver it. App alerts must work even if browser push is not set up.
- If browser alerts are also on for the same phone, the owner would get duplicates. App settings explain how to turn those off.

**Privacy difference:** browser push is encrypted so the push provider cannot read it. Standard Firebase messages can be read by Google. App alerts may include a stock symbol and alert text, but never holdings, share counts or balances.

## Fingerprint lock

On by default when the phone has a screen lock. The app asks on a cold start and after five minutes in the background, with the phone's PIN as fallback. Content stays hidden until it is unlocked. This protects the screen; it does not replace sign-in.

## Code layout

- The app lives in `mobile/` with its own `package.json` and lockfile. It does not join the website's build.
- It imports pure logic from `src/lib` (formatting, session times, holdings and ranking rules). It must not import files that use the browser, Next.js, Node or server settings; an automated check enforces this.
- Charts are drawn natively with SVG, reusing the website's calculations where they are pure.
- The root lint and test commands exclude `mobile/`. A separate CI job type-checks, lints and tests the app when `mobile/` or `src/lib/` changes.
- The repo is public. Signing keys, service-account keys and tokens never enter it. Public identifiers, such as the Supabase publishable key, may.

## Building and installing

- Expo's free plan listed 15 Android builds a month when checked on 2026-12-23. When they run out, wait for the reset or build on this PC with Android Studio. Do not upgrade.
- The signing key must be backed up. Without it, a new version cannot install over the old one.
- Google is extending developer verification to apps installed outside the Play Store. Check the rules for Kenya before the first install. Expected routes are a free limited-distribution account or installing by USB.

## Order of work

Each step is its own plan and pull request. Backend changes are tested and released before the app needs them, because merging to `main` deploys the website.

1. **Prove it on the phone:** app sign-in, Watchlist, and one stock page with the chart. These screens use the approved look. Stop and review here: if sign-in, chart smoothness or installation is poor, fix that before continuing.
2. **Today, Markets and Search.**
3. **Holdings:** account storage and the website move, then the Portfolio tab.
4. **Alerts and fingerprint lock.**

## What the owner must do

- Google Cloud: create the Android sign-in client. Supabase: add its client ID to the Google provider.
- Create a free Expo account and a free Firebase project.
- Approve each database migration and each merge.
- Test on the phone.

Exact steps come with the plan for each stage. No passwords or keys are pasted into chat.

## How we know it works

- **Sign-in:** the owner gets in. Another Google account, an expired token and a forged token all get 401. A bearer request with a bad token and a good cookie is still refused. Existing website sign-in and cron tests still pass.
- **Holdings:** totals on the phone match the website for the same day. Another user cannot read them. Outdated saves are refused, and a failed upload leaves the browser copy intact.
- **Alerts:** a test alert reaches the locked phone and opens the right stock. Quiet hours and the daily cap hold.
- **Data honesty:** tests cover missing prices, old data, no exchange rate, an empty watchlist and no connection.
- **Feel:** scrolling and chart dragging are smooth on the owner's phone in a release build.
- **Website:** all current CI checks pass on every pull request.

## Left to the builder

Component structure, navigation and data-fetching libraries, chart gestures, and the storage method, provided it handles the full session size securely. Choose current Expo-supported versions when work starts and prefer few dependencies.

## Calls made without asking the owner

- Holdings are view-only on the phone.
- Fingerprint lock is on by default, with a five-minute timeout.
- Alerts go directly to Firebase rather than also passing through Expo's service.
