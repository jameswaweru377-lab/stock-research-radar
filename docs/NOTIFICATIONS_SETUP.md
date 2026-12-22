# Set up your notifications

Do this once, after the notification update (#216) is live. You need your computer, your phone, your existing Supabase project and your Cloudflare account. You do not need to change the app code or deploy it from GitHub.

**Keep your keys private.** Work alone on your computer. Do not share your screen or send screenshots of the steps that show keys. Never paste a real token, token hash, owner UUID or chat ID into GitHub, chat or a support message. No new service-role key, paid service or GitHub secret is needed.

## 1. Find your owner UUID and check the existing database

1. Sign in at [Supabase](https://supabase.com/dashboard). Open the project already used by Stock Research Radar.
2. On the left, click **Authentication** > **Users**. Find the row with your own sign-in email. Click the row and copy its **User UID** (also called ID or UUID). Do not copy your project ID. Do not create a new user.
3. Open [Cloudflare](https://dash.cloudflare.com) in another tab. Click **Workers & Pages** > **stock-research-radar** > **Settings** > **Variables and Secrets**. This is the app Worker. Do NOT open `radar-market-listings`.
4. The UUID must be the same for both `RADAR_RESEARCH_OWNER_ID` and `RADAR_INVESTMENT_OWNER_ID` in the app's runtime settings. If the values are hidden, use your original private setup record. Do not try to reveal them. If you cannot confirm them, stop and check with the person who set up your account. Changing the owner IDs to the wrong account can lock you out.
5. In Cloudflare, check for the following **names** in the Variables and Secrets list. Do not click to reveal a value or copy the list into chat.

   | Already needed | What to check |
   | --- | --- |
   | `SUPABASE_URL` | Present, for this Supabase project |
   | `SUPABASE_PUBLISHABLE_KEY` | Present, the project's publishable key, not a service-role key |
   | `RADAR_RESEARCH_OWNER_ID`, `RADAR_INVESTMENT_OWNER_ID` | Both present, same UUID from Step 1 |
   | `RADAR_PRIVATE_SITE_ENABLED`, `RADAR_CLOUD_SYNC_ENABLED`, `RADAR_STUDIO_REPORT_ENABLED` | Already set to `true` |
   | `RADAR_PUSH_ENABLED` | `true` for phone push, after the original push setup |
   | `RADAR_PUSH_TOKEN`, `RADAR_PUSH_ENCRYPTION_KEY` | Both present |
   | `RADAR_PUSH_VAPID_PRIVATE_KEY`, `RADAR_PUSH_VAPID_PUBLIC_KEY`, `RADAR_PUSH_VAPID_SUBJECT` | All present, from the original push setup |

   Leave existing keys alone. For hidden values, check their **names** and use the readiness tests below. If a push key or the original push setup is missing, see the **Owner deployment gate** in [NOTIFICATIONS_MOBILE.md](NOTIFICATIONS_MOBILE.md#owner-deployment-gate). Complete that first if you want phone push. Do not make up keys or turn on push without its storage and matching keys.

6. Back in Supabase, click **SQL Editor** > **New query** (the **+** button). Paste this check and click **Run**. It only shows a result, not any keys.

   ```sql
   SELECT CASE WHEN
     to_regclass('public.radar_watchlist_items') IS NOT NULL
     AND to_regclass('radar_push_private.config') IS NOT NULL
     AND to_regclass('radar_push_private.subscriptions') IS NOT NULL
     AND to_regprocedure('radar_push_private.authorize(text,uuid)') IS NOT NULL
     AND to_regprocedure('radar_push_private.account(text,uuid,text,text,text)') IS NOT NULL
   THEN 'ok' ELSE 'missing earlier setup' END AS earlier_setup;
   ```

   If you see `missing earlier setup`, stop. The account/watchlist migration 0002 and original daily-report and push migrations 0005/0006 must already be installed. See the [original push setup](NOTIFICATIONS_MOBILE.md#owner-deployment-gate). Do not run old migrations again over an existing database.

7. Open **Integrations** > **Data API** (or **Project Settings** > **Data API**). Check **Exposed schemas**. Leave `public` available. Never add `radar_notification_private` or `radar_push_private` to the exposed list. If either is already exposed, remove just that private schema and save.

## 2. Make your notification key on Windows

1. Press the Windows key, type **cmd**, and open **Command Prompt**. These commands are for CMD, not PowerShell.
2. Type `node --version` and press Enter. If a version appears, continue (Node 18 or later is needed for the Telegram command).
3. Copy this whole command into CMD and press Enter once:

   ```cmd
   node -e "const c=require('node:crypto');const t=c.randomBytes(32).toString('hex');console.log('RAW TOKEN: '+t);console.log('SHA-256 HASH: '+c.createHash('sha256').update(t,'utf8').digest('hex'))"
   ```

4. You will see two lines. Both contain 64 lowercase letters and digits. They are **different**.
   - **RAW TOKEN:** copy only the characters after the label. This is `RADAR_NOTIFICATION_TOKEN`. It goes into Cloudflare as a Secret in Step 5. It is never used in SQL.
   - **SHA-256 HASH:** copy only the characters after the label. This goes into SQL in Step 3. The hash is calculated from the text of the raw token, not its decoded bytes.
5. Keep this CMD window open privately until setup is done. Do not generate the token again halfway through. Do not reuse a push, cron, report or other existing token. If you repeat the setup later, use the same owner and matching token/hash pair. If you lost the original token, make a new pair and replace both the hash in Supabase and the raw secret in Cloudflare.

## 3. Install the notification tables

1. Open [notifications-setup.sql](notifications-setup.sql) on GitHub. Click **Raw**, then press Ctrl+A and Ctrl+C to copy the whole file.
2. Return to your Supabase project. Click **SQL Editor** > **New query**. Paste the whole file.
3. Find `<OWNER_UUID>` near the end. Replace the placeholder, including its angle brackets, with the UUID you copied in Step 1. Leave the single quotes around it.
4. Find `<TOKEN_SHA256>` near the end. Replace the placeholder, including angle brackets, with the **SHA-256 HASH** from Step 2. Leave the single quotes around it. Do NOT paste the raw token.
5. Click **Run** once. The file installs 0024, 0025, 0026 and 0027 in that order, then saves the owner and hash. All changes succeed together or roll back together. It is safe to run it again with the same owner and hash; it keeps existing inbox rows, settings and push subscriptions.
6. If you see an error, stop at this step. Click **New query** and run `ROLLBACK;` if the editor says the transaction is aborted. Fix the error using Step 8, then run the whole corrected file again. Do not run only part of the file. Do not change an existing owner to get past an error.
7. Run the SQL checks in Step 7 before adding the secrets to Cloudflare. Keep the hash only in the private SQL editor, not in any downloaded or edited Git file. Never commit a filled-in copy of this file.

## 4. Create your Telegram bot (optional)

Skip this step if you do not want Telegram. Leave both Telegram secrets unset; in-app and phone push can still work.

1. On your phone, open Telegram. Search for **@BotFather** (the official verified account). Open the chat and tap **Start**.
2. Send `/newbot`. Follow its prompts. Give the bot a name, for example *Radar Alerts*, and choose an available username ending in `bot`.
3. BotFather sends you a bot token. Keep it private. It will go into `TELEGRAM_BOT_TOKEN` in Step 5.
4. Tap the link to your new bot in BotFather's reply. In that private chat, tap **Start** and send the exact text `hi`. Do not send it to BotFather. Do not add your bot to a group.
5. To find your own chat ID, use CMD on your computer. This avoids putting the token in your browser history. Copy and run this command:

   ```cmd
   node -e "const r=require('node:readline').createInterface({input:process.stdin,output:process.stdout});r.question('Paste your BotFather token: ',async t=>{r.close();try{const x=await fetch('https://api.telegram.org/bot'+t.trim()+'/getUpdates',{redirect:'error',signal:AbortSignal.timeout(15000)});const j=await x.json();if(j.ok===true){const ids=[...new Set(j.result.filter(u=>u.message?.chat?.type==='private'&&u.message.text==='hi').map(u=>u.message.chat.id))];if(ids.length===1)console.log('CHAT ID: '+ids[0]);else console.log('Need exactly one private chat with hi.');}else console.log('Telegram HTTP status: '+x.status);}catch{console.log('Request failed. Check your internet connection.');}})"
   ```

6. When CMD asks for the BotFather token, paste just the token and press Enter. It is visible in your local CMD window. Do not paste it into the command itself or into a browser URL. The command contacts only the official Telegram API and prints only the matching chat ID or an error.
7. Copy the number after **CHAT ID:**. That is `TELEGRAM_CHAT_ID`. If there is no ID, send `hi` again in your private bot chat and retry. If several chats match, stop. Use a new bot that only you have messaged. Do not choose a random ID. If a token was shared accidentally, use BotFather to revoke it and get a new one.

## 5. Add the secrets to Cloudflare

1. Open [Cloudflare](https://dash.cloudflare.com). Click **Workers & Pages** > **stock-research-radar** > **Settings**.
2. Scroll to **Variables and Secrets** (runtime settings, not build variables or GitHub secrets). Click **Add**.
3. Under **Type**, choose **Secret** (encrypted), not Text. Enter the name and value from the table below. Click **Add variable** to add the next name if available, or save and repeat.
4. If a name already exists, edit that Secret instead of adding a duplicate.

   | Name (type exactly) | Value to paste |
   | --- | --- |
   | `RADAR_NOTIFICATION_TOKEN` | The **RAW TOKEN** from Step 2, not the hash |
   | `TELEGRAM_BOT_TOKEN` | Your bot token from BotFather |
   | `TELEGRAM_CHAT_ID` | Your private chat ID number from Step 4 |

5. If you skipped Telegram, add only the notification token. Click **Deploy** (or **Save**, if shown) in the Variables and Secrets panel to apply the secret changes to the existing Worker. This dashboard action applies the settings; you do not need a code deployment, a GitHub build or a different Worker.
6. Return to **Variables and Secrets**. Verify the new names are listed as **Secret** with hidden values. Never reveal them. Clear the clipboard (in CMD, run `echo. | clip`; if Windows clipboard history is on, press Win+V and click **Clear all**), run `cls`, and close the CMD window when you are finished. Do not save a copy of the raw keys in the repository. Store any needed backup in your private password manager.

As soon as the runtime notification token and SQL match, the existing 15-minute job can start recording alerts, even with the browser closed. The default background alert switches are on. The defaults are a 3% watchlist move, 10% runner move, $1 million minimum runner dollar volume, quiet hours 00:30 to 06:30 EAT and a limit of 15 automated delivery attempts per day per phone channel (Telegram and Web Push have separate limits). Quiet hours keep alerts in the inbox.

## 6. Renew phone push permission

Do this on each phone you want to receive alerts on, even if daily-report notifications worked before. A previous permission alone is not enough to send the new alert text.

### Android (Chrome)

1. Open [Notification settings](https://stock-research-radar.jameswaweru377.workers.dev/notifications/settings) in Chrome on your phone. Sign in to your owner account if asked.
2. Scroll to **Phone push device consent**. Tap **Check readiness**. Look for **Verified for setup** and **Ready to opt in**.
3. Tap **Enable this device** or **Renew 30-day consent**, whichever is shown. Tap **Allow** if Chrome asks for notification permission. If an old daily-report subscription exists, the button may still say **Enable this device**. Tap it to renew consent for alerts.
4. Tap **Check readiness** again. Look for **Consent active on this device** and **Browser and server consent match**.
5. If blocked, open Chrome's menu > **Settings** > **Site settings** > **Notifications**. Allow the Radar site. Also check Android **Settings** > **Apps** > **Chrome** > **Notifications**. Return to Radar and repeat Steps 2 to 4.

### iPhone (iOS 16.4 or later, Home Screen app only)

1. Open the [Radar site](https://stock-research-radar.jameswaweru377.workers.dev/) in Safari.
2. Tap **Share** (on some versions: **More** > **Share**) > **Add to Home Screen**. If shown, switch on **Open as Web App**. Tap **Add**.
3. Go to the iPhone Home Screen and open the new Radar icon. Do not use the normal Safari tab for push.
4. Sign in if asked. Tap the bell, then **Alert & notification settings** (or open the notification settings page inside the installed app).
5. Under **Phone push device consent**, tap **Check readiness**, then **Enable this device** or **Renew 30-day consent**. Tap **Allow** when asked.
6. Check for **Consent active on this device**. If blocked, open iPhone **Settings** > **Notifications**, select the Radar web app if listed, and allow notifications. Return to the Home Screen app and check again.

Consent lasts up to 30 days. Return here to renew it when needed. Alert text can show on the lock screen, so use your phone's notification privacy settings if you want to hide previews.

## 7. Check that everything works

### A. Supabase checks (do this before Step 5)

1. In Supabase, click **SQL Editor** > **New query**. Paste the query below and click **Run**. It checks the three new tables, the original subscription table, all five new functions, row-level security and permissions.
2. Every result in the **result** column should be `ok`. If the query errors or shows `fix`, stop and repeat Step 3 with the correct owner/hash. Do not grant extra access to fix it.

   ```sql
   WITH tables(name) AS (
     VALUES ('public.radar_notifications'),
            ('radar_notification_private.config'),
            ('radar_notification_private.settings'),
            ('radar_push_private.subscriptions')
   ), functions(name, allowed_role) AS (
     VALUES ('public.radar_notifications_prune()', 'authenticated'),
            ('public.radar_notification_server(text,uuid,text,jsonb,uuid)', 'anon'),
            ('public.radar_notification_engine(text,uuid,text,jsonb)', 'anon'),
            ('public.radar_studio_push_alert(text,uuid,text,text,text,text,timestamptz)', 'anon'),
            ('public.radar_notification_push_claim(text,uuid,text,jsonb)', 'anon')
   ), roles(name) AS (
     VALUES ('anon'), ('authenticated'), ('service_role')
   )
   SELECT 'tables and RLS' AS check_name,
     CASE WHEN (SELECT count(*) FROM tables t JOIN pg_class c
       ON c.oid=to_regclass(t.name) WHERE c.relrowsecurity)=4
       THEN 'ok' ELSE 'fix' END AS result
   UNION ALL
   SELECT 'functions and execute permissions',
     CASE WHEN (SELECT count(*) FROM functions f JOIN pg_proc p
       ON p.oid=to_regprocedure(f.name)
       WHERE p.prosecdef
         AND has_function_privilege(f.allowed_role, p.oid, 'EXECUTE')
         AND NOT EXISTS (SELECT 1 FROM roles r WHERE r.name<>f.allowed_role
           AND has_function_privilege(r.name,p.oid,'EXECUTE'))
         AND NOT EXISTS (SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a
           WHERE a.grantee=0 AND a.privilege_type='EXECUTE'))=5
       THEN 'ok' ELSE 'fix' END
   UNION ALL
   SELECT 'private storage permissions',
     CASE WHEN NOT EXISTS (SELECT 1 FROM roles r
       WHERE has_schema_privilege(r.name,'radar_notification_private','USAGE')
          OR has_any_column_privilege(r.name,'radar_notification_private.config','SELECT,INSERT,UPDATE,REFERENCES')
          OR has_any_column_privilege(r.name,'radar_notification_private.settings','SELECT,INSERT,UPDATE,REFERENCES')
          OR has_table_privilege(r.name,'radar_notification_private.config','DELETE,TRUNCATE,TRIGGER')
          OR has_table_privilege(r.name,'radar_notification_private.settings','DELETE,TRUNCATE,TRIGGER'))
       THEN 'ok' ELSE 'fix' END
   UNION ALL
   SELECT 'inbox owner permissions',
     CASE WHEN has_table_privilege('authenticated','public.radar_notifications','SELECT')
       AND has_column_privilege('authenticated','public.radar_notifications','read_at','UPDATE')
       AND NOT EXISTS (SELECT 1 FROM pg_attribute a
         WHERE a.attrelid='public.radar_notifications'::regclass
           AND a.attnum>0 AND NOT a.attisdropped AND a.attname<>'read_at'
           AND has_column_privilege('authenticated',a.attrelid,a.attnum,'UPDATE'))
       AND NOT has_any_column_privilege('authenticated','public.radar_notifications','INSERT,REFERENCES')
       AND NOT has_table_privilege('authenticated','public.radar_notifications','DELETE,TRUNCATE,TRIGGER')
       AND NOT EXISTS (SELECT 1 FROM roles r WHERE r.name<>'authenticated'
         AND (has_any_column_privilege(r.name,'public.radar_notifications','SELECT,INSERT,UPDATE,REFERENCES')
           OR has_table_privilege(r.name,'public.radar_notifications','DELETE,TRUNCATE,TRIGGER')))
       AND (SELECT count(*) FROM pg_policies WHERE schemaname='public'
         AND tablename='radar_notifications' AND roles=ARRAY['authenticated']::name[]
         AND ((policyname='owner_read' AND cmd='SELECT') OR (policyname='owner_mark_read' AND cmd='UPDATE')))=2
       AND (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='radar_notifications')=2
       THEN 'ok' ELSE 'fix' END
   UNION ALL
   SELECT 'delivery columns',
     CASE WHEN (SELECT count(*) FROM information_schema.columns
       WHERE table_schema='public' AND table_name='radar_notifications'
         AND column_name IN ('telegram_attempts','telegram_attempt_at','telegram_status',
                             'push_attempts','push_attempt_at','push_status'))=6
       AND (SELECT count(*) FROM information_schema.columns
         WHERE table_schema='radar_push_private' AND table_name='subscriptions'
           AND column_name IN ('alert_keys','alert_consented_at'))=2
       THEN 'ok' ELSE 'fix' END;
   ```

3. Click **New query**. Paste the next check. Replace both placeholders with the same UUID and **hash** from Step 3. Click **Run**. It returns only `ok` or `fix`, never the hash or UUID.

   ```sql
   SELECT CASE WHEN EXISTS (
     SELECT 1 FROM radar_notification_private.config
     WHERE singleton AND owner='<OWNER_UUID>'::uuid
       AND token_digest='<TOKEN_SHA256>'
       AND token_digest ~ '^[a-f0-9]{64}$'
   ) THEN 'ok' ELSE 'fix' END AS notification_config;
   ```

   For phone push, also run the following check with the same owner UUID. It checks the existing push config (not the new notification token). If you see `fix`, finish the original push setup first.

   ```sql
   SELECT CASE WHEN EXISTS (
     SELECT 1 FROM radar_push_private.config
     WHERE singleton AND owner_id='<OWNER_UUID>'::uuid
       AND token_digest ~ '^[a-f0-9]{64}$'
   ) THEN 'ok' ELSE 'fix' END AS original_push_config;
   ```

### B. App and phone checks (after Steps 5 and 6)

1. Open [Notification settings](https://stock-research-radar.jameswaweru377.workers.dev/notifications/settings). Sign in. In **Alert delivery**, look for:
   - **In-app: Ready**
   - **Telegram: Configured** (or **Not set up** if you skipped it)
   - **Phone push: Configured · renew device consent**. This is the server configuration label even after renewal. On your phone, the separate consent panel should say **Consent active on this device**.
2. In **Background alerts**, tick **Telegram** and **Phone push** for the channels you want to use. Click **Save settings** and look for **Saved**. Leave In-app on (it is always enabled).
3. Tap **Send test notification** once. Check the results under the button:
   - **In-app: Sent**. The bell's red badge should increase. Tap the bell to see **Radar test notification** in the inbox. Mark it read to clear that unread count.
   - **Telegram: Sent**. Open your bot chat on the phone. You should see **Radar test notification** with its link to Radar. If you skipped Telegram, **Not set up** is expected (or **Disabled** if you unticked it).
   - **Phone push: Sent**. Look for the **Radar test notification** on the phone. Tap it to open the inbox. If it says **Not set up**, check the device setup. **Skipped** means the channel was turned off or the test was already recorded.
4. Check the actual messages on your phone. **Configured** only means the server has the required settings. **Sent** means the provider accepted the message, not that your phone displayed it. A repeat within the same minute may say **Already recorded**. Wait until the next minute before retrying. The manual test is not a market alert and is not subject to the automatic quiet hours or daily delivery limit.

### C. Check the background job

1. In Cloudflare, click **Workers & Pages** > **stock-research-radar** > **Settings** > **Triggers** (or **Trigger Events**). Check for the existing cron schedule `*/15 * * * *`. Do not add a second cron.
2. Open the Worker and click **Observability** to view stored logs (or **Logs** > **Live** for real-time logs). In the log search/filter, look for `Radar alerts cron`. If using Live logs, click **Start log stream** if prompted. Keep the logs open until the next 15-minute boundary (:00, :15, :30 or :45).
3. A completed run writes a log like this (example format only; the two numbers will be actual measurements):

   ```text
   Radar alerts cron { durationMs: <milliseconds>, subrequests: <count> }
   ```

4. Check that the scheduled invocation has a successful outcome and no error. The log is written even if the alert job fails, so the line alone is not proof of success. Repeat after another 15 minutes with the Radar website closed. The job runs without an open tab. No new alert is normal when markets are closed, data is stale or no stock meets your settings.

## 8. If something goes wrong

| What you see | Likely cause | What to do |
| --- | --- | --- |
| SQL: `Owner UUID is not in Authentication > Users`, invalid UUID, or `Existing notification owner differs` / `Existing push owner differs` | Wrong account or project | Return to Authentication > Users. Confirm your own UUID and both Cloudflare owner IDs. Do not change ownership or create another user. |
| SQL: `Replace TOKEN_SHA256`, config check `fix`, or In-app: Unavailable | Wrong hash, missing config row, wrong token, or swapped raw token and hash | Use the same CMD pair. Put ONLY the hash into the SQL placeholders and ONLY the raw token into the app Worker Secret. Run the whole setup again with the same owner. |
| `Settings unavailable`, `Notification storage unavailable`, or cron storage error | Missing SQL, disabled/missing runtime settings, or token/hash mismatch | Repeat the SQL checks. Check that the secrets are on the app Worker, not the listings Worker or build settings. Refresh the page. |
| Telegram: Not set up | One of the two secrets is missing or invalid | Check the two secret names and repeat Step 4. Do not add extra quotation marks or spaces. |
| Telegram: Failed, or Telegram API HTTP 400/403 | Wrong chat ID, bot blocked, or you never started the bot chat | Open your bot, tap Start, send hi, and check your chat ID again. Unblock the bot if needed. |
| Telegram API HTTP 401 | Wrong or revoked bot token | Get the current token from BotFather and replace only the Telegram bot token Secret. |
| Phone push: Not set up, Not verified, or Permission blocked | No renewed device consent, missing original push setup, or OS/browser permissions blocked | Complete Step 6. Check the original push settings. Use the Home Screen app on iPhone. If the push key changed, tap Disable this device and then enable it again. |
| Phone push: Sent, but nothing appears on the phone | Provider accepted it, but phone delivery is blocked or delayed | Check notification history, Do Not Disturb/Focus and app/browser notification permissions. Check readiness and retry next minute. |
| Supabase HTTP 401/403, `Sign in required`, `Owner required`, or `Unauthorized` | Expired sign-in, wrong owner, project/key mismatch, or SQL token gate rejected the call | Sign in again with your owner account on Radar. Check both IDs, project URL, publishable key and the new token/hash pair. Run the SQL checks. Never disable row-level security or replace the publishable key with a service-role key. |
| No `Radar alerts cron` log | New token missing/invalid, wrong Worker, or no recent scheduled invocation | Check Step 5, ensure the 15-minute trigger and Workers Logs are enabled for stock-research-radar, wait for the next scheduled invocation and check its outcome. |
| No market alerts after a successful test | No matching fresh data, quiet hours, limit reached, or alert type disabled | Check the inbox and Background alerts settings. Wait for a qualifying event or move. Do not lower safety limits to force an alert. |

## 9. Roll back only the notification setup (optional)

Use this only if you want to remove the new notification feature's database setup. It permanently deletes the server notification history, alert settings and renewed alert consent. It preserves your watchlist, daily reports and the original daily-report push subscriptions and keys.

1. In Cloudflare, open **Workers & Pages** > **stock-research-radar** > **Settings** > **Variables and Secrets**. Click **Edit**, then the **X** or delete icon next to `RADAR_NOTIFICATION_TOKEN` first to stop new background alerts. Remove the two Telegram secrets if you added them. Apply the changes with **Deploy** or **Save**. Leave every existing `RADAR_PUSH_*` variable alone. Wait for any in-progress scheduled run to finish.
2. Open [notifications-rollback.sql](notifications-rollback.sql) on GitHub. Click **Raw** and copy the whole file.
3. In your own Supabase project, click **SQL Editor** > **New query**, paste the file, then click **Run**. It removes only the objects introduced in 0024–0027, in a single transaction. It does not use CASCADE. If it fails, stop and keep the notification token removed; do not drop other objects.
4. Refresh the app. The new notification controls will be unavailable until you set them up again. Your older daily-report setup remains. To restore notifications later, begin at Step 1, reinstall and renew device consent.

Official help: [Supabase users](https://supabase.com/docs/guides/auth/users), [Cloudflare secrets](https://developers.cloudflare.com/workers/configuration/secrets/), [Cloudflare logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/), [Telegram bot setup](https://core.telegram.org/bots/tutorial), [Telegram getUpdates](https://core.telegram.org/bots/api#getupdates), [iPhone Home Screen notification support](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/).

## Price levels

Background alerts (Notifications → Background alerts) take up to 10 price levels: a ticker,
"at or above" or "at or below", and a price. The 15-minute alert run checks each level against the
fresh completed-trade snapshot for the current session (Alpaca SIP, 15 minutes delayed; BOATS
overnight). When a stock is at or beyond its level, one alert is stored and sent to Telegram and
phone push under the usual quiet hours and daily limit, and the level is saved as reached with
the session date so it never repeats. "Set again" re-arms it. Levels are kept in the existing
server settings (no database change); alerts use the existing `watchlist-move` kind with a
`level:` dedupe key, so no migration is needed. They are the owner's own levels, never buy or
sell instructions.

## Inbox read history

The All, Market alerts and Reports views show unread messages. Opening a notice link or selecting Mark as read moves it to Older messages (Mark all read does the same for all unread notices). Older messages are shown for the first 24 hours after the original read timestamp; rereading does not extend that time. The server filters expired read rows before pagination, and older local notices with no historical read timestamp are not revived. Unread notifications are not subject to this 24-hour display cutoff. This is inbox visibility, not a new physical deletion job: existing server storage and deduplication retention remain unchanged, as do underlying reports, research history, and alert settings.
