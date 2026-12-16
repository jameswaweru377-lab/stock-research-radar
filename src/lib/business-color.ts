/** Every kind of business keeps one color across the site. Display only: never used in scores or limits. */
export const businessKinds = {
  tech: "Technology", media: "Media", shop: "Shopping", health: "Health", money: "Finance",
  energy: "Energy", make: "Industry", coin: "Crypto", rest: "Other",
} as const;
export type BusinessKind = keyof typeof businessKinds;

// shortcut: hand-checked list of big companies, because the saved sector groups oil, drug and chip makers
// together as "Manufacturing"; replace when the listings service saves a finer sector.
const known: Partial<Record<BusinessKind, string>> = {
  tech: "AAPL MSFT NVDA AVGO ORCL CRM AMD ADBE CSCO ACN IBM INTU NOW QCOM TXN AMAT MU PANW ADI LRCX KLAC INTC SNPS CDNS CRWD ASML TSM ARM PLTR APP SHOP SAP DELL HPQ HPE SNDK WDC STX ANET MRVL NXPI MCHP ON FTNT WDAY DDOG SNOW NET MSTR SMCI EPAM GLW APH TEL CTSH KEYS FICO IT FSLY OKTA ZS TEAM HUBS ADSK MSI ENTG TER NTAP JBL CDW GDDY VRSN AKAM",
  media: "GOOGL GOOG META NFLX DIS CMCSA TMUS VZ T SPOT EA TTWO WBD CHTR RBLX PINS SNAP RDDT TTD LYV ROKU",
  shop: "AMZN TSLA COST WMT HD MCD NKE SBUX LOW TGT TJX BKNG ABNB MAR HLT CMG LULU ROST ORLY AZO DG DLTR KO PEP PG PM MO CL MDLZ KHC GIS KMB EL MNST KDP STZ HSY F GM TM HMC MELI BABA PDD JD EBAY ETSY ANF UBER DASH CVNA YUM DPZ DECK ULTA BBY KR SYY ORLY TSCO KVUE TSN ADM HRL CAG GEHC DKNG LVS WYNN MGM RCL CCL EXPE KMX WSM RL TPR CPNG",
  health: "LLY JNJ UNH ABBV MRK PFE TMO ABT AMGN ISRG DHR BMY GILD VRTX REGN MDT SYK BSX CI ELV CVS HCA ZTS MRNA BIIB EXEL AZN NVS NVO GSK SNY BNTX EW IDXX IQV DXCM ALNY INSM TGTX CGON INCY BMRN NBIX HUM MCK COR CAH A RMD ILMN BBIO ONC GEHC VTRS ALGN HOLX PODD WST LH DGX UTHR JAZZ ARGX",
  money: "BRK.B BRK.A JPM V MA BAC WFC GS MS AXP BLK SCHW C SPGI PGR CB MMC BX KKR ICE CME MCO AON PYPL XYZ COIN HOOD SOFI USB PNC TFC COF AIG MET PRU TRV ALL AFL APO NU FI FIS GPN MSCI MRSH BNY BK STT NTRS FITB RF HBAN KEY CFG MTB SYF RJF AMP NDAQ CBOE HIG WRB L ACGL WTW BRO TROW VCTR IBKR UBS HDB MUFG",
  energy: "XOM CVX COP SLB EOG MPC PSX VLO OXY WMB KMI OKE HAL BKR DVN FANG HES LNG TRGP SHEL BP TTE EQNR PBR CCJ NEE DUK SO D AEP EXC SRE XEL PEG ED CEG VST GEV FSLR ENPH APA DINO EPD ET ENB TRP CQP OVV CTRA EQT AR EXE PR SU CNQ IMO WEC ES ETR AWK DTE PPL AEE CMS FE NRG PCG EIX",
  make: "GE CAT RTX HON UNP BA LMT DE ETN UPS FDX NOC GD WM EMR ITW PH MMM CSX NSC TT JCI CARR OTIS CMI PCAR ROK AME URI PWR VNT LIN SHW APD ECL FCX NEM NUE DOW DD VMC MLM AMT PLD CCI EQIX O SPG HWM TDG CTAS RSG CNI CP SCCO WELL DLR PSA AVB EQR VICI IP CF MOS PPG LYB ALB STLD RS DAR ODFL JBHT XYL DOV FAST GWW PNR IR AXON LHX TXT DAL UAL LUV AAL",
};
const bySymbol = new Map(Object.entries(known).flatMap(([kind, list]) => list.split(" ").map(symbol => [symbol, kind as BusinessKind] as const)));
// Order matters: the first matching word wins.
const words: [BusinessKind, RegExp][] = [
  ["coin", /crypto/i],
  ["health", /health|pharma|medical|biotech|drug/i],
  ["energy", /petrol|oil|gas|energy|coal|utilit/i],
  ["tech", /technolog|comput|electronic|software|semiconduct|chips|business services/i],
  ["media", /communicat|media|entertain|print|telecom/i],
  ["money", /financ|bank|insur|trading|real estate/i],
  ["shop", /retail|consumer|food|beverage|soda|beer|tobacco|apparel|textile|restaurant|hotel|household|recreation|automobile|wholesale|personal services/i],
  ["make", /manufactur|machin|steel|construct|transport|mining|chemical|aircraft|ship|agricultur|metal|rubber|fabricat|defense|measuring|paper/i],
];

/** True for the big companies on the hand-checked list above. */
export const knownBusiness = (symbol: string) => bySymbol.has(symbol.trim().toUpperCase());

export function businessKind(symbol: string, group?: string | null): BusinessKind {
  const ticker = symbol.trim().toUpperCase();
  if (/^[A-Z0-9]+[/-]USD$/.test(ticker)) return "coin";
  return bySymbol.get(ticker) ?? words.find(([, pattern]) => group && pattern.test(group))?.[0] ?? "rest";
}
