import {isSecUserAgentConfigured} from "../sec/client";
import {secContentConfigured} from "../sec/filing-access";

type CapabilityStatus = "supported"|"partial"|"remaining";
type Group = {id:string;label:string;status:CapabilityStatus;detail:string};
type Provider = {name:string;configured:boolean;groups:readonly Group[];note:string;extendedConfigured?:boolean;extendedLabel?:string;additionalConfiguration?:{label:string;configured:boolean}[]};
const group=(id:string,label:string,status:CapabilityStatus,detail:string):Group=>({id,label,status,detail});
/** Counts documented relevant capability groups, not downloaded rows, market completeness, or live entitlement. */
export function providerCoverage(env:Record<string,string|undefined>=process.env){
  const key=(name:string)=>Boolean(env[name]?.trim());
  const providers:Provider[]=[
    {name:"SEC EDGAR",extendedConfigured:secContentConfigured(env),extendedLabel:"Private filing-content and historical evidence",configured:isSecUserAgentConfigured(env.SEC_USER_AGENT),note:"Free public issuer records, subject to Fair Access, issuer taxonomy, filing dates and our existing shared request limit.",groups:[
      group("identity","Ticker, CIK and industry","supported","SEC listing association and verified issuer metadata."),
      group("income","Revenue and income statement","supported","Reported annual and quarterly accounting facts."),
      group("balance","Balance sheet and debt","supported","Reported assets, equity, liabilities, liquidity and debt."),
      group("cashflow","Cash flow and capital expenditure","supported","Reported cash flow and available matched-period cash flow calculations."),
      group("bank","Bank-specific metrics","supported","Direct reported regulatory capital, credit, deposits and net interest metrics."),
      group("shares","Shares outstanding and changes","supported","Reported share counts; not split-reconciled ownership or dilution."),
      group("earnings","EPS and share compensation","supported","Expanded standardized annual and quarterly facts where reported."),
      group("quality","Profitability, returns and capital allocation","supported","Matched-period quality evidence, separate from the existing research score."),
      group("events","Filings, issuer events and disclosures","supported","Parsed filing metadata and material topics with SEC source links."),
      group("history","Historical filing and statement archive","supported","Selectable older submission archive ranges plus up to five years of sourced standardized financial observations. Bounded, not a full mirror."),
      group("insider","Insider ownership and transactions","supported","Issuer-verified Forms 3, 4 and 5 XML: reported owners, non-derivative transactions, codes, shares, prices and holdings from up to two recent filings per lookup."),
      group("beneficial","Beneficial and institutional ownership","partial","Disclosure records and manager filings do not establish ownership in the issuer."),
      group("segments","Detailed business/segment breakdown","supported","Latest verified 10-K/20-F inline-XBRL annual facts for explicitly reported business, geographic and product dimensions, with exact period, currency and source."),
      group("risks","Risk factors, governance and narrative","supported","Bounded source-linked excerpts of substantive annual-report business, risks, management discussion and governance sections when present.")
    ]},
    {name:"Alpaca",extendedConfigured:env.RADAR_PRIVATE_SITE_ENABLED==="true"&&env.ALPACA_CORPORATE_ACTIONS_ENABLED==="true"&&key("ALPACA_API_KEY")&&key("ALPACA_API_SECRET"),extendedLabel:"Corporate-action lookup",additionalConfiguration:[{label:"Historical session, trade and quote research",configured:env.RADAR_PRIVATE_SITE_ENABLED==="true"&&env.ALPACA_HISTORY_ENABLED==="true"&&env.ALPACA_RESEARCH_HISTORY_ENABLED==="true"&&key("ALPACA_API_KEY")&&key("ALPACA_API_SECRET")}],configured:key("ALPACA_API_KEY")&&key("ALPACA_API_SECRET"),note:"Free real-time IEX is single-exchange; historical SIP requires the existing permission and delay. No live consolidated US feed is implied.",groups:[
      group("price","Latest trade and prior close","supported","Regular-session quote only when date, feed and freshness align."),
      group("history","Daily price and volume history","supported","Completed, split-adjusted observations; returns from one day to five years."),
      group("sip","Market-wide historical SIP discovery","supported","Bounded completed-session discovery across supported SEC listings."),
      group("intraday","Intraday bars and volume","supported","On-demand selected session 5-minute OHLCV, VWAP and trade counts from IEX or permitted historical delayed SIP, in addition to existing bounded risk monitoring."),
      group("news","Company news","supported","Bounded recent issuer-linked news."),
      group("quotes","Bid/ask, spread and trade size","supported","Normalized existing IEX snapshots; timestamped and explicitly single-exchange."),
      group("vwap","VWAP and trade counts","supported","Reported snapshot bar metrics, not estimates."),
      group("extended","Pre-market and after-hours","supported","Explicit historical pre-market, regular and after-hours session intervals, with source and verified timestamps; delayed SIP and IEX are never conflated."),
      group("actions","Corporate actions","partial","Permission-gated bounded stock-specific retrieval; not a historical ledger."),
      group("ticks","Historical individual trades and quote tape","supported","On-demand bounded individual historical trades and quotes including exchange, size and spread; 100-row sample only, no full tape or live SIP stream.")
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
  return providers.map(p=>({...p,supported:p.groups.filter(g=>g.status==="supported").length,percent:Math.round(1000*p.groups.filter(g=>g.status==="supported").length/p.groups.length)/10,partial:p.groups.filter(g=>g.status==="partial").length,remaining:p.groups.filter(g=>g.status==="remaining").length}));
}
