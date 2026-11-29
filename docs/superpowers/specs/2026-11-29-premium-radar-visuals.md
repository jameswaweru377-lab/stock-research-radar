# Premium visuals for Stock Research Radar

Intent: upgrade presentation without rearranging the approved Research Studio or chart-first stock page. Preserve light mode, all research functions, evidence labels and no-cost constraints. The reference is Upcomers' general dark, high-contrast presentation and restrained lighting, not its interface or artwork. TradingView is a functional chart reference, not a layout to copy.

## Approach
Retain Next.js, React, TypeScript, CSS and current data/backend architecture. Use native WebGL only for a compact geographic globe, with SVG fallback, optional rotation and reduced-motion/offscreen/hidden-tab safeguards. CSS gradients and transitions provide surface lighting without a new dependency. Add a compact linked heatmap inside the existing market panel, using only same-date, same-source, same-adjustment, status-ok observed closes; unavailable data remains unavailable. The current main-branch stock chart supplies real daily OHLCV and line controls; retain that chart and its layout.

Alternatives considered: full WebGL UI would compromise accessibility and add complexity; installing extra 3D/chart/animation libraries is unnecessary for this scope and requires additional dependency and build validation. Native graphics preserve the current zero-cost stack and enable graceful fallback.

## Constraints
No provider, database, alert, trade, portfolio calculations, routing, or existing application data changes. The globe represents selected city geography, not exchange status or live market data. The heatmap represents tracked comparable names only, not all US equities. Preserve data source/date and fail closed. No external textures or paid APIs. Check typecheck, lint, tests and production build before merging.
