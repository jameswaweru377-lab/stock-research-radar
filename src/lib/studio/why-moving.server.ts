import {fetchWithoutRedirect} from '../fetch-without-redirect';
import {createHash} from 'node:crypto';
import {lunaEnabled,rpc} from './luna-server';
import {readProviderUsage} from './luna-usage';
import type {LunaReport} from './luna';
import {buildEvidence,chronology,evidenceBlock,refusal,validateAnswer,moveLine,whyInstructions,type Evidence,type WhyInput} from './why-moving';

export type WhyAnswer={status:'ok'|'disabled'|'no-permit'|'rejected'|'unavailable';answer:string;by:'rules'|'luna'|'saved'|'fallback';evidence:Evidence[];problems?:string[];note?:string};
const etDate=new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York'});
type Ledger={dayUsed:number;monthUsed:number;reports:(LunaReport&{source?:string})[]};

export function whyRequest(text:string){
 return {model:'gpt-6-luna',store:false,service_tier:'default',tools:[] as never[],max_output_tokens:550,reasoning:{effort:'low'},instructions:whyInstructions,input:text};
}
function answerText(raw:unknown):string|null{
 if(!raw||typeof raw!=='object'||(raw as {status?:unknown}).status!=='completed'||!Array.isArray((raw as {output?:unknown}).output))return null;
 const texts:string[]=[];
 for(const item of (raw as {output:unknown[]}).output)if(item&&typeof item==='object'&&(item as {type?:unknown}).type==='message'&&Array.isArray((item as {content?:unknown}).content))for(const c of (item as {content:{type?:unknown;text?:unknown}[]}).content)if(c.type==='output_text'&&typeof c.text==='string')texts.push(c.text);
 return texts.length===1&&texts[0].length<=1500?texts[0].trim():null;
}
/** Answers "why is it moving?" from collected evidence. Luna is only called when there is a candidate cause. */
export async function answerWhy(input:WhyInput):Promise<WhyAnswer>{
 const ev=buildEvidence(input);
 if(!ev.hasCandidate)return {status:'ok',by:'rules',answer:refusal(ev),evidence:ev.items,note:'Nothing in the evidence could explain this move, so no AI was used.'};
 if(!lunaEnabled())return {status:'disabled',by:'fallback',answer:refusal(ev,'Luna is switched off.'),evidence:ev.items};
 try{
  // Preserve the existing optional quota path. Research defaults to local evidence only.
  const context=chronology(ev);
  if(!context||process.env.RADAR_WHY_REVIEW!=="enabled")return {status:"ok",by:"rules",answer:refusal(ev),evidence:ev.items,note:context??"Timing does not prove a cause."};
  const key=createHash('sha256').update('why-v3|'+input.symbol+'|'+etDate.format(input.now)+'|'+JSON.stringify(ev.items)).digest('hex');
  const ledger=await rpc('read') as Ledger;
  const saved=ledger.reports.find(r=>r.key===key&&r.source==='why-moving');
  if(saved&&typeof saved.impact==='string'&&validateAnswer(saved.impact,ev).ok)return {status:'ok',by:'saved',answer:refusal(ev),evidence:ev.items,note:context};
  if(ledger.dayUsed>=20||ledger.monthUsed>=600)return {status:'no-permit',by:'fallback',answer:refusal(ev,'The daily Luna limit is used up.'),evidence:ev.items};
  const reserved=await rpc('reserve',{p_keys:[key]});
  if(reserved!==key)return {status:'no-permit',by:'fallback',answer:refusal(ev,'This check was already used.'),evidence:ev.items};
  const response=await fetchWithoutRedirect('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+process.env.OPENAI_API_KEY,'Content-Type':'application/json'},body:JSON.stringify(whyRequest(evidenceBlock(ev))),cache:'no-store',signal:AbortSignal.timeout(25000)});
  if(!response.ok)return {status:'unavailable',by:'fallback',answer:refusal(ev,'Luna could not be reached.'),evidence:ev.items};
  const raw:unknown=JSON.parse(await response.text());
  const usage=readProviderUsage(raw);
  if(usage)try{await rpc('record_usage',{p_key:key,p_input:usage.input,p_output:usage.output});}catch{/* the ledger is best effort here */}
  const generated=answerText(raw);
  const text=generated?.replace(/^Move: .*$/m,moveLine(ev));
  if(!text)return {status:'rejected',by:'fallback',answer:refusal(ev,'Luna gave no usable answer.'),evidence:ev.items};
  const check=validateAnswer(text,ev);
  if(!check.ok)return {status:'rejected',by:'fallback',answer:refusal(ev,'Luna\'s answer failed the checks, so it is not shown.'),evidence:ev.items,problems:check.problems};
  const at=input.now.toISOString();
  await rpc('save',{p_key:key,p_report:{key,headline:'Why '+input.symbol+' moved',symbols:[input.symbol],publishedAt:at,generatedAt:at,source:'why-moving',impact:refusal(ev),risk:'',question:'',evidence:ev.items}}).catch(()=>null);
  return {status:'ok',by:'luna',answer:refusal(ev),evidence:ev.items,note:context};
 }catch{return {status:'unavailable',by:'fallback',answer:refusal(ev,'The check could not be completed.'),evidence:ev.items};}
}

