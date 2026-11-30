import {isSecUserAgentConfigured} from "../sec/client";

type CapabilityStatus = "supported"|"partial"|"remaining";
type Group = {id:string;label:string;status:CapabilityStatus;detail:string};
type Provider = {name:string;configured:boolean;groups:readonly Group[];note:string;extendedConfigured?:boolean;extendedLabel?:string};
const group=(id:string,label:string,status:CapabilityStatus,detail:string):Group=>({id,label,status,detail});
/** Counts documented relevant capability groups, not downloaded rows, market completeness, or live entitlement. */
export function providerCoverage(env:Record<string,string|undefined>=process.env){
  const key=(name:string)=>Boolean(env[name]?.trim());
  const providers:Provider[]=[
    {name:"SEC EDGAR",configured:isSecUserAgentConfigured(env.SEC_USER_AGENT),note:"Free public issuer records, subject to Fair Access, issuer taxonomy, filing dates and our existing shared request limit.",groups:[
      group("identity","Ticker, CIK and industry","supported","SEC listing association and verified issuer metadata."),
      group("income","Revenue and income statement","supported","Reported annual and quarterly accounting facts."),
      group("balance","Balance sheet and debt","supported","Reported assets, equity, liabilities, liquidity and debt."),
      group("cashflow","Cash flow and capital expenditure","supported","Reported cash flow and available matched-period cash flow calculations."),
      group("bank","Bank-specific metrics","supported","Direct reported regulatory capital, credit, deposits and net interest metrics."),
      group("shares","Shares outstanding and changes","supported","Reported share counts; not split-reconciled ownership or dilution."),
      group("earnings","EPS and share compensation","supported","Expanded standardized annual and quarterly facts where reported."),
      group("quality","Profitability, returns and capital allocation","supported","Matched-period quality evidence, separate from the existing research score."),
      group("events","Filings, issuer events and disclosures","supported","Parsed filing metadata and material topics with SEC source links."),
      group("history","Historical filing and statement archive","partial","Bounded selected facts and event history; not a full EDGAR mirror."),
      group("insider","Insider ownership and transactions","partial","Source-linked disclosure coverage; actual non-derivative transaction classification requires the separate offline archive parser and validated records."),
      group("beneficial","Beneficial and institutional ownership","partial","Disclosure records and manager filings do not establish ownership in the issuer."),
      group("segments","Detailed business/segment breakdown","partial","Official statement and annual report source links; no complete normalized segment dataset."),
      group("risks","Risk factors, governance and narrative","partial","Material topics and authoritative filing links; no unsupported automated sentiment or future forecast.")
    ]},
    {name:"Alpaca",extendedConfigured:env.RADAR_PRIVATE_SITE_ENABLED==="true"&&env.ALPACA_CORPORATE_ACTIONS_ENABLED==="true"&&key("ALPACA_API_KEY")&&key("ALPACA_API_SECRET"),extendedLabel:"Corporate-action lookup",configured:key("ALPACA_API_KEY")&&key("ALPACA_API_SECRET"),note:"Free real-time IEX is single-exchange; historical SIP requires the existing permission and delay. No live consolidated US feed is implied.",groups:[
      group("price","Latest trade and prior close","supported","Regular-session quote only when date, feed and freshness align."),
      group("history","Daily price and volume history","supported","Completed, split-adjusted observations; returns from one day to five years."),
      group("sip","Market-wide historical SIP discovery","supported","Bounded completed-session discovery across supported SEC listings."),
      group("intraday","Intraday bars and volume","partial","Five-minute risk monitoring for the bounded watch scope and snapshot minute bars."),
      group("news","Company news","supported","Bounded recent issuer-linked news."),
      group("quotes","Bid/ask, spread and trade size","supported","Normalized existing IEX snapshots; timestamped and explicitly single-exchange."),
      group("vwap","VWAP and trade counts","supported","Reported snapshot bar metrics, not estimates."),
      group("extended","Pre-market and after-hours","partial","Snapshot observations labeled by session when available; no full-session extended feed claim."),
      group("actions","Corporate actions","partial","Permission-gated bounded stock-specific retrieval; not a historical ledger."),
      group("ticks","Historical individual trades and quote tape","remaining","No bulk tick storage or full-market stream; unnecessary for the long-term ranking.")
    ]},
    {name:"Finnhub",extendedConfigured:env.RADAR_FINNHUB_EVIDENCE_ENABLED==="true"&&env.RADAR_PRIVATE_SITE_ENABLED==="true"&&env.RADAR_FINNHUB_ENABLED==="true"&&key("FINNHUB_API_KEY"),extendedLabel:"Expanded personal-use evidence",configured:env.RADAR_PRIVATE_SITE_ENABLED==="true"&&env.RADAR_FINNHUB_ENABLED==="true"&&key("FINNHUB_API_KEY"),note:"Personal-use, private owner only. Each request shares the existing Finnhub reservation; availability depends on account entitlement. No licensed data is reused for scoring or public redistribution.",groups:[
      group("ratings","Recommendation trends","supported","Monthly rating counts through the existing owner-only adapter."),
      group("profile","Company profile","supported","Owner-only supporting issuer identity; verify against SEC."),
      group("metrics","Basic financial metrics","supported","Owner-only corroborating metrics; reporting periods must remain distinct."),
      group("eps","Earnings surprises","supported","Reported and estimated EPS, not future share-price forecasts."),
      group("earnings","Earnings calendar","supported","Bounded issuer-specific event dates."),
      group("news","Company news","supported","Recent linked evidence; no automatic ranking changes."),
      group("marketnews","Market news","supported","Bounded owner-only market headlines."),
      group("insider","Insider transactions","supported","Source-labelled reported transactions, not a recommendation."),
      group("sentiment","Insider sentiment","supported","Provider-reported measures, kept separate from SEC ownership."),
      group("peers","Peer companies","supported","Candidate peer identifiers, not verified comparable valuations."),
      group("quote","Independent quote","supported","Source and timestamp shown separately; not a substitute for Alpaca regular-session pricing."),
      group("ipo","IPO calendar","supported","Bounded upcoming market events, not a buy signal.")
    ]}
  ];
  return providers.map(p=>({...p,supported:p.groups.filter(g=>g.status==="supported").length,partial:p.groups.filter(g=>g.status==="partial").length,remaining:p.groups.filter(g=>g.status==="remaining").length}));
}
