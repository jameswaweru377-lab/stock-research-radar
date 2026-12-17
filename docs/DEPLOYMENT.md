> **Historical Phase 1 guide.** Current production is the Cloudflare Worker, with Vercel as the processing backend and fallback. See [RELEASE_PROCESS.md](./RELEASE_PROCESS.md) and [PROJECT_STATUS.md](./PROJECT_STATUS.md).

# Vercel Hobby deployment

1. Review the Phase 1 pull request and confirm the GitHub checks pass.
2. Select the owner's confirmed Hobby scope. The Vercel GitHub integration needs access to this specific private repository. Check commit author eligibility under Hobby.
3. Import the repository as Next.js with Node.js 24. Use a preview from the reviewed feature branch first. Phase 1 needs no environment variables, database, scheduled jobs, or paid add-ons.
4. Verify the returned URL serves the overview, screener and coverage matrix, and that `/api/health` reports `researchMode: "demo"` and `marketFeed: "unavailable"`.
5. Confirm before making a production release. Keep the repository private and use preview access protection where available without extra cost.

Stop if the chosen scope cannot be verified as Hobby or onboarding requires a trial, payment method, or upgrade. The build also runs locally without hosting. See [Vercel Hobby limits](https://vercel.com/docs/plans/hobby) and [Git deployment rules](https://vercel.com/docs/git).
