"use client";

import { useState } from "react";
import styles from "./company-logo.module.css";

/** Official company domains, explicitly mapped to avoid misleading ticker-name guesses. */
const domains: Readonly<Record<string,string>> = {
  EXEL:"exelixis.com", EPAM:"epam.com", ANF:"abercrombie.com", SN:"sharkninja.com",
  TGTX:"tgtherapeutics.com", VNT:"vontier.com", KNSA:"kiniksa.com", CGON:"cgoncology.com",
  CHKP:"checkpoint.com", BBIO:"bridgebio.com", SNDK:"sandisk.com", NVDA:"nvidia.com",
  MRNA:"modernatx.com", AAPL:"apple.com", MSFT:"microsoft.com", AMD:"amd.com",
  COST:"costco.com", WMT:"walmart.com", JPM:"jpmorganchase.com", XOM:"exxonmobil.com",
  GOOGL:"google.com", GOOG:"google.com", AMZN:"amazon.com", META:"meta.com", TSLA:"tesla.com",
  SPY:"ssga.com", QQQ:"invesco.com", VOO:"vanguard.com", DIA:"ssga.com", IWM:"ishares.com",
  MU:"micron.com", AVGO:"broadcom.com", INTC:"intel.com", ORCL:"oracle.com", CRM:"salesforce.com",
  ADBE:"adobe.com", NFLX:"netflix.com", PLTR:"palantir.com", ARM:"arm.com", SMCI:"supermicro.com",
  IBM:"ibm.com", QCOM:"qualcomm.com", TSM:"tsmc.com", ASML:"asml.com", SAP:"sap.com",
  UNH:"unitedhealthgroup.com", JNJ:"jnj.com", LLY:"lilly.com", PFE:"pfizer.com", ABBV:"abbvie.com",
  MRK:"merck.com", NVO:"novonordisk.com", V:"visa.com", MA:"mastercard.com", BAC:"bankofamerica.com",
  WFC:"wellsfargo.com", GS:"goldmansachs.com", MS:"morganstanley.com", C:"citigroup.com",
  "BRK.B":"berkshirehathaway.com", "BRK-B":"berkshirehathaway.com", KO:"coca-colacompany.com",
  PEP:"pepsico.com", MCD:"mcdonalds.com", NKE:"nike.com", SBUX:"starbucks.com", DIS:"thewaltdisneycompany.com",
  CAT:"caterpillar.com", BA:"boeing.com", GE:"geaerospace.com", F:"ford.com", GM:"gm.com",
  UBER:"uber.com", LYFT:"lyft.com", SHOP:"shopify.com", PYPL:"paypal.com", COIN:"coinbase.com",
  HOOD:"robinhood.com", RBLX:"roblox.com", SPOT:"spotify.com", PANW:"paloaltonetworks.com",
  CRWD:"crowdstrike.com", NET:"cloudflare.com", DDOG:"datadoghq.com", CVX:"chevron.com",
  HD:"homedepot.com", LOW:"lowes.com", TGT:"target.com", ADP:"adp.com", WDAY:"workday.com",
};

export function companyLogoUrl(symbol: string): string | null {
  const key = symbol.trim().toUpperCase();
  const domain = Object.hasOwn(domains,key) ? domains[key] : undefined;
  return domain ? `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128` : null;
}

/** A decorative square brand badge; adjacent text remains the accessible company name. */
export function CompanyLogo({symbol,size=28,className=""}:{symbol:string;size?:number;className?:string}) {
  const url = companyLogoUrl(symbol);
  const [failedUrl,setFailedUrl] = useState<string|null>(null);
  const [loadedUrl,setLoadedUrl] = useState<string|null>(null);
  const canLoad = !!url && failedUrl !== url;
  const visible = canLoad && loadedUrl === url;
  return <span className={`${styles.logo} ${className}`} style={{width:size,height:size,flexBasis:size}} aria-hidden="true" data-brand={visible ? "image" : "fallback"}>
    <span className={styles.initial}>{symbol.trim().slice(0,2).toUpperCase()}</span>
    {/* eslint-disable-next-line @next/next/no-img-element -- public external favicon, no image optimization or server proxy */}
    {canLoad && <img src={url} alt="" width={size} height={size} loading="lazy" decoding="async" referrerPolicy="no-referrer" ref={img=>{if(img?.complete && img.naturalWidth>0)setLoadedUrl(url);}} onLoad={()=>setLoadedUrl(url)} onError={()=>setFailedUrl(url)}/>}
  </span>;
}
