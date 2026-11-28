"use client";

import { useState } from "react";
import { calculateContribution } from "../lib/studio/budget";

const money=(n:number)=>new Intl.NumberFormat("en-US",{style:"currency",currency:"USD"}).format(n);
const parsed=(s:string)=>s.trim()===""?null:Number(s);
export function ContributionCalculator(){
 const [amount,setAmount]=useState("10000");
 const [rate,setRate]=useState("");
 const [conversion,setConversion]=useState("0");
 const [fee,setFee]=useState("0");
 const [price,setPrice]=useState("");
 const result=calculateContribution({contributionKes:parsed(amount)??NaN,kesPerUsd:parsed(rate),conversionFeePercent:parsed(conversion)??NaN,fixedFeeUsd:parsed(fee)??NaN,priceUsd:parsed(price)});
 const fields=[["Monthly contribution (KSh)",amount,setAmount,"1"],["Exchange rate (KES per USD)",rate,setRate,"0.01"],["Conversion fee (%)",conversion,setConversion,"0.01"],["Fixed funding / transaction fee (USD)",fee,setFee,"0.01"],["Optional share price (USD)",price,setPrice,"0.01"]] as const;
 return <section className="panel p-5 space-y-4" aria-labelledby="contribution-title">
 <div><p className="eyebrow">Kenya contribution planning</p><h2 id="contribution-title" className="text-xl font-semibold">Monthly USD budget</h2><p className="muted text-sm">Estimate the dollars left after converting your shillings and fees. Enter your actual exchange rate from your funding provider. No funds move.</p></div>
 <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{fields.map(([label,value,set,step])=><label key={label} className="space-y-1 text-sm block"><span>{label}</span><input className="control w-full" type="number" min="0" step={step} value={value} onChange={e=>set(e.target.value)} inputMode="decimal" /></label>)}</div>
 <div className="rounded-xl border border-[var(--line)] p-4" aria-live="polite">{result?<><dl className="grid gap-3 sm:grid-cols-3"><div><dt className="muted text-xs">Before fees</dt><dd className="font-semibold">{money(result.convertedUsd)}</dd></div><div><dt className="muted text-xs">Conversion fee</dt><dd className="font-semibold">{money(result.conversionCostUsd)}</dd></div><div><dt className="muted text-xs">Available after fees</dt><dd className="text-2xl font-semibold">{money(result.netUsd)}</dd></div></dl>{result.wholeShares!==null&&<p className="mt-3 text-sm">At the entered price, this covers up to {result.wholeShares} whole share{result.wholeShares===1?"":"s"}, with {money(result.unusedUsd??0)} remaining. This is an affordability estimate, not an allocation recommendation.</p>}</>:<p className="muted text-sm">{rate.trim()===""?"Enter your actual exchange rate to calculate a budget.":"Check that your amounts, fees and exchange rate are valid."}</p>}</div>
 <p className="muted text-xs">Manual estimates only. Zero fee is an assumption, not a broker quote. Exchange rate and share price are not live; taxes, spread, funding delays and fractional-share rules can change the result.</p>
 </section>;
}
