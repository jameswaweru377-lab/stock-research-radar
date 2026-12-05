# Private site authentication

The production flag RADAR_PRIVATE_SITE_ENABLED enables server-side request authorization. The immutable Supabase owner UUID is the existing RADAR_INVESTMENT_OWNER_ID; no email or credentials should be committed. Keep the existing password as a recovery path. Google sign-in requests identity scopes only, not Google Sheets access. The existing spreadsheet authorization remains independent.

Configure Google OAuth in Supabase Auth, using its provider callback URL in Google Cloud. In Supabase URL Configuration allow the exact production site /api/auth/callback URL and approved main aliases. Disable public signups after verifying the existing user's automatic identity linking. Keep cron paths protected by their existing server secrets; cron routes are exempt from interactive authentication.

Sessions use HttpOnly, secure, same-site cookies. No tokens go to localStorage. Refresh rotates through Supabase as needed, with a rolling 30-day browser cookie lifetime. Sign out clears session cookies. A user without the configured UUID is denied. Browser research data already stored locally stays unchanged. Do not enable the production flag until the password fallback and Google provider configuration are verified.

Cloudflare runtime compatibility: Supabase credential requests use `fetchWithoutRedirect` to reject upstream redirects without transmitting secrets to an alternative destination. This avoids the unsupported `redirect: "error"` initialization on older Workers compatibility dates. Keep redirect rejection and owner verification intact.
