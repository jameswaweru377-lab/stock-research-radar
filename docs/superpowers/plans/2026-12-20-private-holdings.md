# Private holdings implementation plan

**Goal:** Add a read-only tracking view alongside the independent paper ledger, with manual snapshot entry and dated value history.

**Architecture:** Verify the owner session on the server before rendering the view. Store data only in this site's browser storage, scoped to the owner; no backend writes, tracking, quote requests, or actual data in the repository. The data is device/browser-specific and not encrypted by the application. This is not a broker connection.

- Validate complete snapshot drafts and saved history with fictional-row tests. Keep share precision as entered text and amounts in integer USD cents.
- Review before saving. Use a new dated snapshot for updates, with the option to copy the prior rows. Retain unresolved labels and optional quantities.
- Show value grouped by account and plot recorded observations only. Suppress totals if any value is unknown. Do not infer profit, cost basis, or trades. Defer the portfolio scorecard.
- Confirm the private-route boundary and practice-ledger independence. Run the normal regression checks before proposing deployment.
