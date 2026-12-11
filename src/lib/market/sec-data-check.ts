/** Checks the weekly SEC frames file for figures that look wrong before the screener uses them.
 * Fixed rules find suspects; a free Cloudflare Workers AI model then gives each suspect a verdict
 * code only (plausible, unsure, likely error). Rows judged likely errors, and rows that break
 * accounting identities outright, are held back from screens until the next weekly refresh. */
import type {SecFundamentals} from "./sec-fundamentals";

export type DataCheckVerdict="likely-error"|"unsure"|"plausible"|"unchecked";
export type DataCheck={reasons:string[];verdict:DataCheckVerdict};
export type AiBinding={run(model:string,input:Record<string,unknown>):Promise<unknown>};
export const dataCheckModel="@cf/meta/llama-3.1-8b-instruct-fp8-fast";
export const dataCheckLimits={maxRows:25,maxOutputTokens:200} as const;

const big=(a:number|null,b:number|null,times:number)=>a!==null&&b!==null&&b>0&&Math.abs(a)>times*b;

/** Breaks an accounting identity: never shown, whatever the model says. */
export function impossibleReasons(f:SecFundamentals):string[]{
 const out:string[]=[];
 if(f.revenue!==null&&f.revenue<0)out.push("negative revenue");
 if(f.dilutedShares!==null&&f.dilutedShares<=0)out.push("zero or negative share count");
 if(f.currentAssets!==null&&f.assets!==null&&f.assets>0&&f.currentAssets>f.assets*1.01)out.push("current assets above total assets");
 if(f.currentLiabilities!==null&&f.liabilities!==null&&f.liabilities>0&&f.currentLiabilities>f.liabilities*1.01)out.push("current liabilities above total liabilities");
 return out;
}

/** Unusual but possible: the model decides. Typical cause is a unit or tag mix-up in one filing. */
export function suspectReasons(f:SecFundamentals):string[]{
 const out:string[]=[];
 if(f.revenue!==null&&f.revenuePrior!==null&&f.revenuePrior>0&&(f.revenue>f.revenuePrior*20||(f.revenue>=0&&f.revenue<f.revenuePrior*0.01)))out.push("revenue changed more than 20 times in a year");
 if(big(f.netIncome,f.revenue,20))out.push("net income more than 20 times revenue");
 if(big(f.operatingCashFlow,f.revenue,20))out.push("operating cash flow more than 20 times revenue");
 if(f.assets!==null&&f.liabilities!==null&&f.equity!==null&&f.assets>0&&Math.abs(f.assets-(f.liabilities+f.equity))>f.assets*0.5)out.push("assets far from liabilities plus equity");
 if(f.dilutedShares!==null&&f.dilutedShares>0&&(f.dilutedShares>30e9||f.dilutedShares<10_000))out.push("unusual share count");
 return out;
}

const fig=(n:number|null)=>n===null?"n/a":String(Math.round(n));
export function checkRequest(rows:{ticker:string;f:SecFundamentals;reasons:string[]}[]){
 const list=rows.map((r,i)=>`${i+1}. ${r.ticker}: revenue ${fig(r.f.revenue)}, prior revenue ${fig(r.f.revenuePrior)}, net income ${fig(r.f.netIncome)}, operating cash flow ${fig(r.f.operatingCashFlow)}, assets ${fig(r.f.assets)}, liabilities ${fig(r.f.liabilities)}, equity ${fig(r.f.equity)}, diluted shares ${fig(r.f.dilutedShares)}. Flags: ${r.reasons.join("; ")}.`).join("\n");
 return {messages:[
  {role:"system",content:"You check annual US company figures (USD) taken from SEC XBRL filings for data errors such as values reported in thousands instead of dollars, a wrong tag, or a mismatched period. For each numbered company give a verdict: 2 = likely a data error, 1 = unsure, 0 = plausible for a real company (for example a biotech with tiny revenue, a holding company, or a real acquisition). Reply with JSON only: {\"v\":[{\"i\":1,\"s\":0},...]} covering every number."},
  {role:"user",content:list},
 ],max_tokens:dataCheckLimits.maxOutputTokens,temperature:0};
}

export function parseCheck(raw:unknown,count:number):Map<number,0|1|2>|null{
 const text=typeof raw==="string"?raw:raw&&typeof raw==="object"&&"response" in raw?(raw as {response:unknown}).response:null;
 let value:unknown=text;
 if(typeof text==="string"){const a=text.indexOf("{"),b=text.lastIndexOf("}");if(a<0||b<=a||b-a>6000)return null;try{value=JSON.parse(text.slice(a,b+1));}catch{return null;}}
 const rows=(value as {v?:unknown})?.v;if(!Array.isArray(rows))return null;
 const out=new Map<number,0|1|2>();
 for(const row of rows){const {i,s}=(row??{}) as {i?:unknown;s?:unknown};
  if(!Number.isInteger(i)||(i as number)<1||(i as number)>count||(s!==0&&s!==1&&s!==2))return null;out.set(i as number,s);}
 return out.size?out:null;
}

/** One bounded model call per weekly file. Without the model, only impossible rows are held back. */
export async function runDataCheck(byTicker:Record<string,SecFundamentals>,ai?:AiBinding):Promise<Record<string,DataCheck>>{
 const checks:Record<string,DataCheck>={},suspects:{ticker:string;f:SecFundamentals;reasons:string[]}[]=[];
 for(const ticker of Object.keys(byTicker).sort()){
  const f=byTicker[ticker],hard=impossibleReasons(f);
  if(hard.length){checks[ticker]={reasons:hard,verdict:"likely-error"};continue;}
  const soft=suspectReasons(f);
  if(soft.length){checks[ticker]={reasons:soft,verdict:"unchecked"};suspects.push({ticker,f,reasons:soft});}
 }
 // Largest companies first: an error there misleads the most screens.
 const batch=suspects.sort((a,b)=>Math.abs(b.f.revenue??0)-Math.abs(a.f.revenue??0)||a.ticker.localeCompare(b.ticker)).slice(0,dataCheckLimits.maxRows);
 if(!ai||!batch.length)return checks;
 try{
  const raw=await Promise.race([ai.run(dataCheckModel,checkRequest(batch)),new Promise<null>(r=>setTimeout(()=>r(null),20000))]);
  const verdicts=parseCheck(raw,batch.length);
  if(verdicts)batch.forEach((row,i)=>{const s=verdicts.get(i+1);if(s!==undefined)checks[row.ticker].verdict=s===2?"likely-error":s===1?"unsure":"plausible";});
 }catch{/* keep "unchecked": figures stay visible */}
 return checks;
}

export const heldBack=(check:DataCheck|undefined)=>check?.verdict==="likely-error";
