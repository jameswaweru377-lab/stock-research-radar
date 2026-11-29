import type { CompanyResearch } from "./types";
import type { SecListingAssociation } from "../sec/discovery-catalog";

/** Research leads only, not declared peers: every candidate must independently pass
 * SEC issuer, precise industry, period, and market-price checks. */
const industryLeads: [RegExp,string[]][] = [
  [/software|programming|computer processing/,["ORCL","CRM","ADBE","NOW","INTU","ADSK","PTC","MANH","TYL","WDAY","SNPS","CDNS","APP","GEN"]],
  [/it services|computer services|data processing/,["CTSH","DXC","IT","G","CACI","SAIC","LDOS","KBR","IBM","ACN","GLOB"]],
  [/household appliances|household equipment|appliances/,["WHR","AOS","FSS","NWL","HELE","TT","JCI","MOD"]],
  [/equipment rental|leasing/,["URI","HRI","WSC","RCII","R","MGRC","ATLC","CPRT","UHAL"]],
  [/consumer electronics|electronic equipment/,["DELL","HPQ","LOGI","GRMN","SONO","VZIO","SONY"]],
  [/semiconductor|flash storage|memory/,["MU","SNDK","WDC","STX","AVGO","MRVL","INTC","AMD","MCHP","ON","TXN","ADI","QCOM"]],
  [/apparel retail|clothing/,["AEO","URBN","GAP","BKE","BURL","ROST","TJX"]],
  [/broadline retail|department stores|retail stores/,["TGT","WMT","COST","BJ","DG","DLTR"]],
  [/oil and gas|petroleum/,["CVX","COP","OXY","EOG","FANG","MRO","MPC"]],
];
export function independentPeerCandidates(focal:CompanyResearch, companies:CompanyResearch[], catalog:SecListingAssociation[], excluded:string[]=[]):string[]{
  const valid=new Map(catalog.map(row=>[row.symbol,row]));
  const ownCik=valid.get(focal.symbol)?.cik;
  const seen=new Set<string>([focal.symbol,...excluded]);
  const issuers=new Set<string>([...(ownCik?[ownCik]:[]),...excluded.flatMap(s=>valid.get(s)?.cik?[valid.get(s)!.cik]:[])]);
  const result:string[]=[];
  const add=(symbol:string)=>{
    const row=valid.get(symbol);
    if(!row||seen.has(symbol)||issuers.has(row.cik)||! /^(NYSE|NASDAQ|NYSE AMERICAN|NYSE MKT|AMEX)$/i.test(row.exchange))return;
    seen.add(symbol);issuers.add(row.cik);result.push(symbol);
  };
  // Prefer independently classified issuers in the active research pool.
  if(focal.fundamentals.issuerSic) for(const c of companies)if(c.fundamentals.issuerSic===focal.fundamentals.issuerSic)add(c.symbol);
  const industry=focal.industry.toLowerCase();
  for(const [pattern,leads] of industryLeads)if(pattern.test(industry))for(const symbol of leads)add(symbol);
  // Catalog issuer-name matches are research leads only; never an industry assertion.
  const words=industry.split(/[^a-z]+/).filter(w=>w.length>=5&&!["services","industry","manufacturing","equipment","miscellaneous","prepackaged","technology"].includes(w));
  if(words.length)for(const row of catalog)if(words.some(word=>row.name.toLowerCase().split(/[^a-z]+/).includes(word)))add(row.symbol);
  return result.slice(0,4);
}
