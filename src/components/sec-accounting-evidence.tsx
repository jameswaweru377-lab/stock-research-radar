import type {SecFinancialFact} from "../lib/sec/types";
import type {AccountingQualityEvidence} from "../lib/sec/accounting-quality";
import {accountingHighlights,accountingValue} from "../lib/studio/accounting-highlights";
import type {OwnershipDisclosureEvidence,OwnershipDisclosureKind} from "../lib/sec/ownership-disclosures";
import {CurrencyAmount} from "./currency";

const groups=[
  {label:"Income statement and earnings",keys:["revenue","costOfRevenue","grossProfit","operatingExpenses","researchAndDevelopment","sellingGeneralAdministrative","operatingIncome","interestExpense","nonoperatingInterestExpense","pretaxIncome","incomeTaxExpense","netIncome","incomeToCommon","basicEps","dilutedEps","stockBasedCompensation","depreciationAmortization"]},
  {label:"Balance sheet and liquidity",keys:["totalAssets","currentAssets","cashAndEquivalents","shortTermInvestments","inventory","accountsReceivable","propertyPlantEquipment","goodwill","intangibleAssets","totalLiabilities","currentLiabilities","accountsPayable","stockholdersEquity","retainedEarnings","debt","debtCurrent","debtNoncurrent","shortTermBorrowings","deferredRevenueCurrent","operatingLeaseLiabilityCurrent","operatingLeaseLiabilityNoncurrent"]},
  {label:"Cash flow and shareholder capital",keys:["operatingCashFlow","capitalExpenditures","investingCashFlow","financingCashFlow","acquisitionCashPayments","dividendsPaid","commonDividendsPaid","dividendsPerShareDeclared","commonStockRepurchases","commonStockIssuanceProceeds","weightedBasicShares","weightedDilutedShares","sharesIssued","sharesOutstanding","debtIssuanceProceeds","debtRepayments"]}
] as const;
const labels:Record<string,string>={revenue:"Revenue",grossProfit:"Gross profit",operatingIncome:"Operating income",netIncome:"Net income",totalAssets:"Total assets",totalLiabilities:"Total liabilities",cashAndEquivalents:"Cash and equivalents",operatingCashFlow:"Operating cash flow",capitalExpenditures:"Capital expenditures",basicEps:"Basic EPS",dilutedEps:"Diluted EPS",researchAndDevelopment:"Research and development",stockBasedCompensation:"Stock-based compensation",dividendsPaid:"Cash dividends paid",commonStockRepurchases:"Common stock repurchases",sharesOutstanding:"Common shares outstanding"};
const safeLink=(url:string)=>{try{const u=new URL(url);return u.protocol==="https:"&&(u.hostname==="www.sec.gov"||u.hostname==="sec.gov")&&u.pathname.startsWith("/Archives/edgar/")?u.href:null}catch{return null}};
function FilingLink({fact}:{fact:SecFinancialFact}){
  const href=safeLink(fact.sourceUrl);
  return href?<a className="underline" href={href} target="_blank" rel="noreferrer">{fact.form} · {fact.filed}</a>:<span>{fact.form} · {fact.filed}</span>;
}
function FactTable({keys,history}:{keys:readonly string[];history:Record<string,SecFinancialFact[]>}){
  return <div className="overflow-x-auto"><table className="data-table">
    <thead><tr><th scope="col">Metric</th><th scope="col">Latest reported value</th><th scope="col">Reported period</th><th scope="col">Filing</th></tr></thead>
    <tbody>{keys.map(key=>{const fact=history[key]?.[0];return <tr key={key}><th scope="row">{fact?.label??labels[key]??key}</th>
      <td>{fact?<CurrencyAmount value={fact.value} unit={fact.unit}/>:<span className="muted">Not reported</span>}</td>
      <td>{fact?(fact.start?fact.start+" to "+fact.end:fact.end):"—"}</td><td>{fact?<FilingLink fact={fact}/>:"—"}</td></tr>})}</tbody>
  </table></div>;
}
export function SecExpandedFacts({history}:{history:Record<string,SecFinancialFact[]>}){
  const used=new Set<string>(groups.flatMap(g=>[...g.keys]));
  const visibleKeys=Object.keys(history).filter(key=>history[key]?.length);
  const others=visibleKeys.filter(key=>!used.has(key));
  return <div className="space-y-3">
    <p className="muted text-sm">{visibleKeys.length} reported accounting metrics available in the returned SEC facts. Each row shows its own period and filing date; fiscal periods and currency units can differ. Missing values are not zero.</p>
    {groups.map((group,i)=><details key={group.label} open={i===0||undefined}>
      <summary className="font-semibold cursor-pointer">{group.label} · {group.keys.filter(k=>history[k]?.length).length} reported metrics</summary>
      <div className="pt-2"><FactTable keys={group.keys.filter(k=>history[k]?.length||labels[k])} history={history}/></div>
    </details>)}
    {others.length>0&&<details><summary className="font-semibold cursor-pointer">Additional / sector-specific reported metrics · {others.length}</summary><FactTable keys={others} history={history}/></details>}
    <details><summary className="font-semibold cursor-pointer">Reported financial history</summary>
      <p className="muted text-xs pt-2">Validated provider observations, limited to the recent retained rows per metric. Periods may be annual, quarterly or year-to-date; they are not summed.</p>
      {visibleKeys.map(key=>history[key].length>1&&<details className="mt-2" key={key}><summary className="cursor-pointer text-sm">{history[key][0].label} · {history[key].length} observations</summary><div className="overflow-x-auto"><table className="data-table"><thead><tr><th>Period</th><th>Reported value</th><th>Filing</th></tr></thead><tbody>{history[key].map((fact,i)=><tr key={i}><td>{fact.start?fact.start+" to "+fact.end:fact.end}</td><td><CurrencyAmount value={fact.value} unit={fact.unit}/></td><td><FilingLink fact={fact}/></td></tr>)}</tbody></table></div></details>)}
    </details>
  </div>;
}
export function AccountingQualityPanel({evidence}:{evidence?:AccountingQualityEvidence}){
  const summary=accountingHighlights(evidence);
  return <section className="panel p-5 space-y-3" aria-label="Accounting quality evidence">
    <div className="flex flex-wrap gap-2 justify-between"><h2 className="text-xl font-semibold">Accounting quality &amp; capital allocation</h2><span className="studio-chip">{summary?summary.available+"/"+summary.total+" observations":"Unavailable"}</span></div>
    <p className="muted text-sm">Reported financial performance and matched-period ratios, separate from the research score. Historical accounting evidence is not a forecast.</p>
    {summary&&summary.observations.length>0?<div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
      {summary.observations.map(o=><div key={o.metric} className="rounded-lg border border-[var(--line)] p-3"><p className="muted text-xs">{o.label}</p><p className="text-xl font-semibold tabular-nums">{accountingValue(o)}</p>
        <p className="muted text-xs">{o.periodEnd} · Filed {o.filed}</p><p className="muted text-xs">{o.basis}</p>
        <div className="flex flex-wrap gap-2 text-xs">{o.sourceUrls.map((url,i)=>{const href=safeLink(url);return href?<a key={url} href={href} className="underline" target="_blank" rel="noreferrer">SEC source {i+1}</a>:null})}</div></div>)}
    </div>:<p className="muted">No validated accounting-quality ratios available.</p>}
    {evidence?.unavailable?.length?<details><summary className="font-semibold">Unavailable or non-comparable metrics ({evidence.unavailable.length})</summary><ul className="list-disc pl-5 space-y-1 text-sm">{evidence.unavailable.map(o=><li key={o.metric}>{o.label}: {o.reason}</li>)}</ul></details>:null}
    {evidence?.cautions?.length?<ul className="list-disc pl-5 space-y-1 text-sm muted">{evidence.cautions.map(c=><li key={c}>{c}</li>)}</ul>:null}
    <p className="muted text-xs">Source: {evidence?.source??"SEC EDGAR"} · Checked {evidence?.retrievedAt??"Unavailable"}</p>
  </section>;
}
const disclosureLabels:Record<OwnershipDisclosureKind,string>={insider:"Insider statements (Forms 3, 4 and 5)",beneficial:"Beneficial ownership filings (Schedule 13D/G)","institutional-manager":"Reporting-manager filings (Form 13F)",proxy:"Proxy statements and governance","annual-report":"Annual reports: risks and segments"};
export function SecOwnershipDisclosures({evidence}:{evidence?:OwnershipDisclosureEvidence}){
  return <section className="panel p-5 space-y-3" aria-label="Ownership disclosure sources">
    <h2 className="text-xl font-semibold">Ownership, governance &amp; disclosure sources</h2>
    <p className="muted text-sm">These are dated SEC filing links, not measured ownership percentages or classified insider purchases and sales. A filing index is evidence of reporting, not a trade or recommendation.</p>
    {Object.entries(disclosureLabels).map(([kind,label])=>{const records=evidence?.records.filter(r=>r.kind===kind)??[];return <details key={kind} open={kind==="insider"||undefined}><summary className="font-semibold cursor-pointer">{label} · {records.length} links</summary>
      {records.length?<ul className="space-y-2 mt-2 text-sm">{records.map(r=><li key={r.accession}><a className="underline font-semibold" href={r.url} target="_blank" rel="noreferrer">{r.form} · {r.filed}</a><p className="muted text-xs">{r.label}{r.reportDate?" · Report date "+r.reportDate:""}</p></li>)}</ul>:<p className="muted text-sm">No qualifying disclosure in the available response; underlying data is not established.</p>}</details>})}
    <p className="muted text-xs">{evidence?.reason??"SEC ownership disclosure evidence unavailable."}</p>
    <p className="muted text-xs">{evidence?.source??"SEC EDGAR Submissions"} · Checked {evidence?.checkedAt??"Unavailable"}</p>
  </section>;
}
