# Android app

The app lives in `mobile/` (Expo, React Native). It signs in with Google, reads the website's own APIs, and shares pure logic from `src/lib`. It saves only the sign-in session, in Android's encrypted storage.

## One-time setup (owner)

1. In Supabase, open **Project Settings > API Keys** and copy the **publishable** key (`sb_publishable_…`), never the secret one. Put it in `mobile/src/config.ts`. It is public by design.
2. Create a free Expo account. In `mobile/`, run `npx eas-cli@latest login`, then `npx eas-cli@latest init`, then `npx eas-cli@latest update:configure`. Commit the change to `app.json`, and keep `runtimeVersion` on the `appVersion` policy.
3. Run `npx eas-cli@latest credentials --platform android`, choose the `preview` profile and create a keystore. Note its SHA-1. Download a backup and keep it outside this repository: without this key, new versions cannot install over the old one.
4. In the Google Cloud project used for website sign-in, create an **Android** OAuth client with package `app.researchradar.android` and that SHA-1.
5. In Supabase, open the Google provider and add the new client ID after the existing web client ID. Leave **Skip nonce check** off. If sign-in fails because of the nonce, stop and look into it; do not switch that on.

## Releasing

**Full version (APK).** Needed the first time, and whenever `app.json`, a dependency, an icon or a font changes.

1. Raise `version` and `android.versionCode` in `mobile/app.json`.
2. In `mobile/`, run `npx eas-cli@latest build --platform android --profile preview`.
3. Download the APK and attach it to a GitHub release tagged `android-v<version>`:
   `gh release create android-v1.0.0 radar-1.0.0.apk --title "Radar for Android 1.0.0" --latest=false`

The same APK works for a first install and for updating an older one.

**Small update.** For changes to screens and logic only. In `mobile/`, run
`npx eas-cli@latest update --channel preview --environment preview --message "What changed"`.
The app downloads it when started and uses it the next time it is started. Close it fully (swipe it away) in between; switching back to it does not count. It reaches only phones on the same `version`.

Stay on Expo's free plan. If a limit is reached, wait; do not upgrade.

## Installing

Open the release on the phone, download the APK, and allow the browser to install apps when Android asks. The repository is public, so anyone can download the APK; only the owner's Google account can sign in.

Android's developer verification (checked 23 December 2026, [source](https://developer.android.com/developer-verification)) started on 30 September 2026 in Brazil, Indonesia, Singapore and Thailand. Kenya is not listed, and Google plans a global rollout in 2027. Google describes a free limited distribution account for up to 50 devices, with no government ID. Check again before 2027 releases.

## Phone checklist

Not run yet. Record the date and result of each.

- Sign in works; a second Google account is refused.
- Still signed in after closing the app for over an hour.
- Watchlist stocks, prices and changes match the website at the same moment.
- A stock added on the phone appears on the website, and the reverse.
- Today: the market countdown, watchlist movers and strong companies match the website, and the sky turns to day when New York opens.
- Markets: Gainers, Losers and Ranked match the website at the same moment.
- Portfolio: the total and the day's move match My Holdings on the website at the same moment, in dollars and in shillings, and a change saved on the website shows after pulling down.
- Search finds a company by name and by ticker, and its star saves to the watchlist.
- The watchlist appears before its prices on a slow connection, and changing tabs does not load it again.
- Nairobi and New York times are right.
- Aeroplane mode, at launch and in use, shows the offline message and does not sign out.
- The chart follows a finger and the page still scrolls.
- Largest system font, TalkBack, dark mode and light mode are usable.
- A small update arrives after the app is fully closed and started twice.
