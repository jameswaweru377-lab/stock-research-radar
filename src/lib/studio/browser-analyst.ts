/** Browser-native, on-device inference. No cloud model, remote calls or score edits. */
import type { AnalystBrief, AnalystItem, AnalystTopic } from "./analyst";
export type BrowserModelAvailability = "available"|"downloadable"|"downloading"|"unavailable"|"unsupported"|"check-failed";
type Session={prompt:(prompt:string,options:{responseConstraint:object;signal:AbortSignal})=>Promise<string>;destroy:()=>void};
export type BrowserLanguageModel={availability:(options:object)=>Promise<string>;create:(options:object)=>Promise<Session>};
export type BrowserAnalystResult={status:"unavailable";reason:string}|{status:"draft";focus:AnalystItem[]};
const options={expectedInputs:[{type:"text",languages:["en"]}],expectedOutputs:[{type:"text",languages:["en"]}]};
const topics=new Set<AnalystTopic>(["financial-coverage","revenue","earnings","cash-flow","leverage","valuation","financial-health","price-coverage","price-return","relative-return","volatility","market-coverage","market-regime","news-coverage","material-news","business-risk","research-validation"]);
const groups=[["facts","fact"],["strengths","strength"],["cautions","caution"],["questions","question"]] as const;
const unavailable=():BrowserAnalystResult=>({status:"unavailable",reason:"On-device model output was unavailable or could not be validated. The sourced rule-based analysis remains available."});
export function nativeBrowserModel():BrowserLanguageModel|undefined {
 if(typeof window==="undefined")return undefined;
 const api=(window as unknown as {LanguageModel?:BrowserLanguageModel}).LanguageModel;
 return api&&typeof api.availability==="function"&&typeof api.create==="function"?api:undefined;
}
export async function browserModelAvailability(api:BrowserLanguageModel|undefined):Promise<BrowserModelAvailability>{
 if(!api)return "unsupported";
 try{const status=await api.availability(options);return status==="available"||status==="downloadable"||status==="downloading"||status==="unavailable"?status:"check-failed"}catch{return "check-failed"}
}
export async function runBrowserAnalyst(brief:AnalystBrief,api:BrowserLanguageModel|undefined,userRequested:boolean,signal?:AbortSignal):Promise<BrowserAnalystResult>{
 if(!api||!userRequested||signal?.aborted||brief.mode!=="deterministic")return unavailable();
 const byId=new Map<string,AnalystItem>();const evidence:{id:string;group:string;topic:AnalystTopic;value?:number}[]=[];
 for(const [group,kind] of groups){
  const items=brief[group];if(!Array.isArray(items)||items.length>24)return unavailable();
  for(const item of items){
   if(!item||!topics.has(item.topic)||item.id!==kind+"-"+item.topic||byId.has(item.id)||typeof item.text!=="string"||item.text.length>700||typeof item.source!=="string"||item.source.length>500||item.value!==undefined&&(!Number.isFinite(item.value)||Math.abs(item.value)>1e18))return unavailable();
   byId.set(item.id,item);evidence.push({id:item.id,group:kind,topic:item.topic,...(item.value!==undefined?{value:item.value}:{})});
  }
 }
 if(!evidence.length||evidence.length>48)return unavailable();
 const timeout=AbortSignal.timeout(120_000),combined=signal?AbortSignal.any([signal,timeout]):timeout;
 let session:Session|undefined;
 try{
  // Call create during the user's click, before an awaited availability check.
  session=await api.create({...options,signal:combined});
  if(combined.aborted)return unavailable();
  const prompt=["Choose up to five existing evidence IDs in order of research importance from this evidence list. You cannot add facts or give investment instructions. Include material-news caution if present, at least one caution and one question if available. Output only a JSON object with focusIds. Numeric values are source-derived metrics, missing does not mean zero.",JSON.stringify(evidence)].join("\n");
  const answer=await session.prompt(prompt,{signal:combined,responseConstraint:{type:"object",properties:{focusIds:{type:"array",items:{type:"string",enum:evidence.map(e=>e.id)},minItems:1,maxItems:5,uniqueItems:true}},required:["focusIds"],additionalProperties:false}});
  if(combined.aborted||typeof answer!=="string"||answer.length>2500)return unavailable();
  const parsed:unknown=JSON.parse(answer);
  if(!parsed||typeof parsed!=="object"||Array.isArray(parsed)||Object.keys(parsed).length!==1||!("focusIds" in parsed)||!Array.isArray(parsed.focusIds))return unavailable();
  const ids=parsed.focusIds;
  if(ids.length<1||ids.length>5||new Set(ids).size!==ids.length||ids.some(id=>typeof id!=="string"||!byId.has(id)))return unavailable();
  if(byId.has("caution-material-news")&&!ids.includes("caution-material-news"))return unavailable();
  if(brief.cautions.length&&!ids.some(id=>id.startsWith("caution-"))||brief.questions.length&&!ids.some(id=>id.startsWith("question-")))return unavailable();
  return {status:"draft",focus:ids.map(id=>byId.get(id)!)};
 }catch{return unavailable()}finally{try{session?.destroy()}catch{/* model release best effort */}}
}

/** Uses the same validation as the actual analyst, with no issuer, research or portfolio data. */
export async function runBrowserModelDiagnostic(api:BrowserLanguageModel|undefined,userRequested:boolean,signal?:AbortSignal):Promise<{status:"validated"|"unavailable"}> {
 const fixture:AnalystBrief={symbol:"DEMO",mode:"deterministic",summary:"Synthetic test, not research data.",
  facts:[],strengths:[],
  cautions:[{id:"caution-material-news",topic:"material-news",text:"Example caution",source:"Synthetic diagnostic"}],
  questions:[{id:"question-material-news",topic:"material-news",text:"Example question",source:"Synthetic diagnostic"}]};
 const result=await runBrowserAnalyst(fixture,api,userRequested,signal);
 return {status:result.status==="draft"?"validated":"unavailable"};
}
