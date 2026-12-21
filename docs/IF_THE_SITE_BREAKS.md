# If the site breaks

## 1. The site is down or a page fails
1. Cloudflare dashboard → Workers & Pages → `stock-research-radar` → **Deployments**.
2. Pick the last version that worked → **Rollback**. This changes the code only, not stored data.
3. Then look at **Observability** (filter level = error) to find the cause, and fix it with a pull request.

## 2. A job shows "Problem" on the Tools page
Observability → search `Scheduled`. `readiness HTTP 503` means the database did not answer in time.
The company screen runs only while the US market is open.

## 4. A health alert names a failed data check
The 3-hourly health workflow opens a `health-alert` issue naming the checks that failed:
- `quote`, `chart`, `listingSearch`: NVDA's live price, chart or saved listing could not be read.
- `priceAgreement`: a large stock's last close disagrees with Finnhub's by more than 1% (a split one feed missed, a stale session or a bad price).
- `backgroundJobs`: a job shows Problem on the Tools page (see section 2).
- `secFigures`: the weekly SEC figures used by the screener are missing or more than nine days old. Check the `radar-market-listings` Worker's logs for the SEC refresh.
- `exchangeRate`: the USD/KES rate could not be read or is more than two days old.

## 3. Stored records were lost
Copies are in Google Drive, folder **Radar backups**. A file name is the record's key with `/` written as
`__`, then `~` and a short version code. Take the newest version, download it, and put it back:

```powershell
npx wrangler r2 object put "radar-market-listings/forward-test/v1/state.json" --file ".\forward-test__v1__state.json~1a2b3c4d" --remote
```

## Set up the backup (once)
1. In PowerShell, make a random token and copy it to the clipboard:
```powershell
$b = New-Object byte[] 32; [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b); -join ($b | ForEach-Object { $_.ToString('x2') }) | Set-Clipboard
```
2. Cloudflare → the Worker → Settings → Variables and secrets → add **secret** `RADAR_BACKUP_TOKEN`.
3. script.google.com → New project → paste `docs/backup/drive-backup.gs`. Project Settings → Script
   properties → add `BACKUP_TOKEN` with the same value.
4. Run `backup` once, allow access, then add a daily trigger (clock icon).

## What is not backed up
- **The Supabase database** (watchlist, notes, paper portfolio, score records). The free plan keeps no
  restorable backup for you. Export it by hand now and then: `npx supabase db dump --data-only -f backup.sql`
  (asks for your database password), and put the file in the Drive folder.
- Price caches and listings. The site rebuilds them.
