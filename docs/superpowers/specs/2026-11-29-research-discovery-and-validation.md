# Discovery, monitored evidence and prospective validation
Approved scope: implement the remaining phase on the existing Stock Research Radar website, preserving light/navy style, US$0 and research/paper-only. No orders, subscriptions to paid services, automatic broker/account actions or PesaTrack modifications.

## Design
- Broader discovery searches a cached official SEC name/ticker/exchange directory; label coverage accurately. Keep the 20-name automatic research universe bounded. On-demand discovery may link official filings and request authorized history, but never extrapolate scores to all listed assets.
- Issuer filings include official recent reported events and comparable ownership data. Future calendar dates require official issuer evidence; unavailable dates remain unknown. Bank evidence needs a separate financial context without an unvalidated ranking.
- Daily public archive captures immutable versioned point-in-time score observations, then evaluates future 5/20 observed sessions with contemporaneous benchmark closes. No historical reconstruction with current knowledge, no fictitious track record. Sample counts and evaluation caveats.
- Background alerts reuse the once-daily scheduled job. Authenticated, explicit opt-in browser push if safely supported, with secure cryptography and endpoint allowlisting; never send buy alerts. Persisted daily inbox is the fallback. No false promise of continuous or real-time monitoring.
- Optional browser on-device AI via native LanguageModel API only, explicit click, no cloud fallback. It selects existing source-backed evidence IDs and includes risk/open questions. No external inference keys, no freeform claims, no score changes. Model download only after user chooses the UI action; deterministic explanation remains available.
- Existing score remains provisional. Historical survivorship/point-in-time backfill, independent future event coverage and broader market scans require verified inputs. No paid commitments.
