/**
 * Direct, bounded interpretation of an issuer's official annual report.
 * SEC EDGAR XBRL Guide (https://www.sec.gov/files/edgar/filer-information/specifications/xbrl-guide-2026-06-29.pdf),
 * SEC Form 10-K (https://www.sec.gov/about/forms/form10-k.pdf), and Form 20-F
 * (https://www.sec.gov/about/forms/form20-f.pdf). This is evidence, not a forecast.
 */
import { parseDocument, DomUtils } from "htmlparser2";

type Child = ReturnType<typeof parseDocument>["children"][number];
type Element = Extract<Child,{attribs:Record<string,string>}>;
type EvidenceStatus = "ok"|"partial"|"unavailable";
export type SecFilingContentMetadata = {cik:string;form:"10-K"|"20-F";filed:string;reportDate:string;accession:string;url:string};
type NarrativeId = "business"|"risks"|"management"|"governance";
export type SecNarrativeSection = {id:NarrativeId;label:string;heading:string;excerpt:string};
export type SecSegmentRecord = {concept:string;metric:string;dimension:string;member:string;unit:string;value:number;periodStart:string|null;periodEnd:string;contextRef?:string;memberNamespace?:string;decimals?:string|null};
export type SecFilingContentEvidence = {
  status:EvidenceStatus;source:"SEC EDGAR annual report";sourceUrl:string|null;cik:string|null;accession:string|null;
  form:string|null;filed:string|null;asOf:string|null;retrievedAt:string|null;reason:string;
  narratives:{status:EvidenceStatus;reason:string;sections:SecNarrativeSection[]};
  segments:{status:EvidenceStatus;reason:string;records:SecSegmentRecord[]};
};
const MAX_HTML=15_000_000;
const MAX_NODES=300_000;
const MAX_DEPTH=256;
const MAX_RECORDS=100;
const DAY=86_400_000;

const canonicalCik=(v:unknown):string|null=>typeof v==="string"&&/^\d{1,10}$/.test(v)&&Number(v)>0?v.padStart(10,"0"):null;
function date(v:unknown):number|null {
  if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v))return null;
  const n=Date.parse(v+"T00:00:00Z");
  return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===v?n:null;
}
function validMetadata(meta:SecFilingContentMetadata,retrievedAt:string):boolean {
  if(!meta||!canonicalCik(meta.cik)||!["10-K","20-F"].includes(meta.form)||!/^\d{10}-\d{2}-\d{6}$/.test(meta.accession))return false;
  const filed=date(meta.filed),period=date(meta.reportDate);
  const checked=typeof retrievedAt==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?Z$/.test(retrievedAt)?Date.parse(retrievedAt):NaN;
  if(filed===null||period===null||period>filed||!Number.isFinite(checked)||filed>checked)return false;
  try{
    const u=new URL(meta.url);
    const path=/^\/Archives\/edgar\/data\/(\d{1,10})\/(\d{18})\/([A-Za-z0-9_.-]+\.html?)$/i.exec(u.pathname);
    // Require canonical origin, verified CIK/accession and a literal archive primary-document filename.
    return u.origin==="https://www.sec.gov"&&!u.username&&!u.password&&!u.search&&!u.hash&&!!path&&
      canonicalCik(path[1])===canonicalCik(meta.cik)&&path[2]===meta.accession.replaceAll("-","")&&!path[3].includes("..")&&
      meta.url===u.href;
  }catch{return false}
}
function unavailable(reason:string,meta?:SecFilingContentMetadata,retrievedAt?:string):SecFilingContentEvidence{
  return {status:"unavailable",source:"SEC EDGAR annual report",sourceUrl:meta?.url??null,cik:meta?canonicalCik(meta.cik):null,
    accession:meta?.accession??null,form:meta?.form??null,filed:meta?.filed??null,asOf:meta?.reportDate??null,retrievedAt:retrievedAt??null,reason,
    narratives:{status:"unavailable",reason,sections:[]},segments:{status:"unavailable",reason,records:[]}};
}
const tag=(e:Element)=>e.name.toLowerCase();
function attr(e:Element,name:string):string|undefined {
  if(Object.hasOwn(e.attribs,name))return e.attribs[name];
  const key=Object.keys(e.attribs).find(k=>k.toLowerCase()===name.toLowerCase());
  return key===undefined?undefined:e.attribs[key];
}
const qname=/^([A-Za-z_][A-Za-z0-9_.-]{0,79}):([A-Za-z_][A-Za-z0-9_.-]{0,159})$/;
function namespace(e:Element,prefix:string):string|null {
  let cur:Element|null=e;
  for(let n=0;cur&&n<=MAX_DEPTH;n++){
    if(Object.hasOwn(cur.attribs,"xmlns:"+prefix))return cur.attribs["xmlns:"+prefix];
    const parent:Element["parent"]=cur.parent;
    cur=parent&&DomUtils.isTag(parent)?parent:null;
  }
  return null;
}
// Use namespace URI and local name, never a prefix alone.
function standardName(e:Element,name:string):string|null {
  const m=qname.exec(name);
  if(!m)return null;
  const uri=namespace(e,m[1]);
  if(!uri)return null;
  const families:[RegExp,string][]=[
    [/^https?:\/\/www\.xbrl\.org\/2013\/inlineXBRL$/,"ix"],
    [/^https?:\/\/www\.xbrl\.org\/2003\/instance$/,"xbrli"],
    [/^https?:\/\/xbrl\.org\/2006\/xbrldi$/,"xbrldi"],
    [/^https?:\/\/www\.xbrl\.org\/2006\/xbrldi$/,"xbrldi"],
    [/^https?:\/\/xbrl\.sec\.gov\/dei\/20\d\d(?:-\d\d-\d\d)?$/,"dei"],
    [/^https?:\/\/(?:www\.)?fasb\.org\/us-gaap\/20\d\d(?:-\d\d-\d\d)?$/,"us-gaap"],
    [/^https?:\/\/(?:www\.)?fasb\.org\/srt\/20\d\d(?:-\d\d-\d\d)?$/,"srt"],
    [/^https?:\/\/xbrl\.ifrs\.org\/taxonomy\/20\d\d-\d\d-\d\d\/ifrs-full$/,"ifrs-full"],
    [/^https?:\/\/www\.xbrl\.org\/2003\/iso4217$/,"iso4217"],
    [/^https?:\/\/www\.xbrl\.org\/inlineXBRL\/transformation\/20\d\d-\d\d-\d\d$/,"ixt"],
    [/^https?:\/\/www\.sec\.gov\/inlineXBRL\/transformation\/20\d\d-\d\d-\d\d$/,"ixt-sec"],
  ];
  const family=families.find(([pattern])=>pattern.test(uri))?.[1];
  return family?family+":"+m[2]:null;
}
const canonicalTag=(e:Element):string=>standardName(e,e.name)??"";
const direct=(e:Element,name:string):Element[]=>e.children.filter((c):c is Element=>DomUtils.isTag(c)&&canonicalTag(c)===name);
const one=(e:Element,name:string):Element|null=>{const matches=direct(e,name);return matches.length===1?matches[0]:null};
const normalized=(s:string)=>s.replace(/[\s\u00a0\u2007\u202f]+/g," ").trim();
function boundedText(e:Element,max=256):string|null{
  let out="",visits=0;const stack:Child[]=[...e.children].reverse();
  while(stack.length){
    const n=stack.pop()!;
    if(++visits>2000)return null;
    if(n.type==="text"){out+=n.data;if(out.length>max)return null;}
    else if(DomUtils.isTag(n)){
      if(["script","style"].includes(tag(n))||canonicalTag(n)==="ix:exclude"||canonicalTag(n)==="ix:nonFraction"||canonicalTag(n)==="ix:nonNumeric")return null;
      for(let i=n.children.length-1;i>=0;i--)stack.push(n.children[i]);
    }
  }
  return normalized(out);
}
function parseTree(html:string):{elements:Element[];root:ReturnType<typeof parseDocument>}|null{
  if(typeof html!=="string"||!html.length||html.length>MAX_HTML||Buffer.byteLength(html,"utf8")>MAX_HTML)return null;
  const root=parseDocument(html,{xmlMode:false,lowerCaseTags:false,lowerCaseAttributeNames:false,recognizeSelfClosing:true});
  const elements:Element[]=[];
  const stack=root.children.map(n=>({n,depth:1})).reverse();
  let count=0;
  while(stack.length){
    const {n,depth}=stack.pop()!;
    if(++count>MAX_NODES||depth>MAX_DEPTH)return null;
    if(DomUtils.isTag(n)){elements.push(n);for(let i=n.children.length-1;i>=0;i--)stack.push({n:n.children[i],depth:depth+1});}
  }
  return {elements,root};
}
type Context={cik:string;start:string|null;end:string;members:{dimension:string;member:string;memberNamespace:string}[]};
function parseContext(e:Element):Context|null{
  const entity=one(e,"xbrli:entity"),period=one(e,"xbrli:period");
  if(!entity||!period||e.children.some(c=>DomUtils.isTag(c)&&!['xbrli:entity','xbrli:period','xbrli:scenario'].includes(canonicalTag(c))))return null;
  const identifier=one(entity,"xbrli:identifier");
  if(!identifier||entity.children.some(c=>DomUtils.isTag(c)&&!["xbrli:identifier","xbrli:segment"].includes(canonicalTag(c)))||!/^https?:\/\/www\.sec\.gov\/CIK$/.test(attr(identifier,"scheme")??""))return null;
  const cik=canonicalCik(boundedText(identifier));
  if(!cik)return null;
  const instant=one(period,"xbrli:instant"),start=one(period,"xbrli:startDate"),end=one(period,"xbrli:endDate");
  const periodTags=period.children.filter(DomUtils.isTag);
  if(instant?periodTags.length!==1:periodTags.length!==2)return null;
  const s=start?boundedText(start):null, t=instant?boundedText(instant):end?boundedText(end):null;
  const sDate=date(s),tDate=date(t);
  if(tDate===null||!t||(instant&&(start||end))||(!instant&&(sDate===null||!s||sDate>tDate)))return null;
  // A segment and scenario each may contain only explicit members. No typed member or other scenario qualifiers.
  const containers=[...direct(entity,"xbrli:segment"),...direct(e,"xbrli:scenario")];
  if(containers.length>2||direct(entity,"xbrli:segment").length>1||direct(e,"xbrli:scenario").length>1)return null;
  const members:Context["members"]=[];
  for(const container of containers){
    for(const n of container.children){
      if(n.type==="text"&&!n.data.trim())continue;
      if(!DomUtils.isTag(n)||canonicalTag(n)!=="xbrldi:explicitMember")return null;
      const dim=standardName(n,attr(n,"dimension")??"");
      const member=boundedText(n),m=member&&qname.exec(member);
      const memberNamespace=m?namespace(n,m[1]):null;
      if(!dim||!member||!memberNamespace)return null;
      members.push({dimension:dim,member,memberNamespace});
      if(members.length>4)return null;
    }
  }
  return {cik,start:s,end:t,members};
}
const currencies=new Set(Intl.supportedValuesOf("currency"));
function parseCurrency(e:Element):string|null{
  // No inferred currencies, shares, denominators or conversion: accept only one explicit ISO 4217 measure.
  if(e.children.some(c=>DomUtils.isTag(c)&&canonicalTag(c)!=="xbrli:measure"))return null;
  const m=one(e,"xbrli:measure"),raw=m&&boundedText(m);
  const name=m&&raw?standardName(m,raw):null;
  return name&&/^iso4217:[A-Z]{3}$/.test(name)&&currencies.has(name.slice(8))?name.slice(8):null;
}
const localId=(v:unknown):v is string=>typeof v==="string"&&/^[A-Za-z_][A-Za-z0-9_.:-]{0,255}$/.test(v);
function register<T>(map:Map<string,T|null>,id:string|undefined,value:T|null){
  if(!localId(id))return;
  // Duplicate IDs are invalid even if equal; no arbitrary document-order selection.
  map.set(id,map.has(id)?null:value);
}
const months=new Map(["january","february","march","april","may","june","july","august","september","october","november","december"].flatMap((m,i)=>[[m,i+1],[m.slice(0,3),i+1]] as [string,number][]));
function identityDate(value:string,format:string|null):string|null{
  if(date(value)!==null&&(!format||format==="ixt:date-year-month-day"))return value;
  if(!format||!/^ixt:(?:date-monthname-day-year-en|datemonthdayyearen|date-month-day-year|datemonthdayyear|date-day-monthname-year-en|datedaymonthyearen)$/.test(format))return null;
  let parts:RegExpExecArray|null;
  let y:string,m:number|undefined,d:string;
  if((parts=/^([A-Za-z]+)\.? (\d{1,2}),? (\d{4})$/.exec(value))&&/monthname-day-year|monthdayyearen/.test(format)){m=months.get(parts[1].toLowerCase());d=parts[2];y=parts[3];}
  else if((parts=/^(\d{1,2}) ([A-Za-z]+) (\d{4})$/.exec(value))&&/day-monthname-year|daymonthyearen/.test(format)){d=parts[1];m=months.get(parts[2].toLowerCase());y=parts[3];}
  else if((parts=/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})$/.exec(value))&&/month-day-year|datemonthdayyear$/.test(format)){m=Number(parts[1]);d=parts[2];y=parts[3];}
  else return null;
  const iso=y+"-"+String(m).padStart(2,"0")+"-"+d.padStart(2,"0");
  return date(iso)!==null?iso:null;
}
function verifiedIdentity(elements:Element[],contexts:Map<string,Context|null>,meta:SecFilingContentMetadata):boolean{
  const result=new Map<string,Set<string|null>>();
  const expected:Record<string,string>={"dei:DocumentType":meta.form,"dei:EntityCentralIndexKey":canonicalCik(meta.cik)!,"dei:DocumentPeriodEndDate":meta.reportDate};
  for(const e of elements){
    if(canonicalTag(e)!=="ix:nonNumeric")continue;
    const concept=standardName(e,attr(e,"name")??"");
    if(!concept||!Object.hasOwn(expected,concept))continue;
    const ctx=contexts.get(attr(e,"contextRef")??"");
    if(!ctx||ctx.members.length||ctx.end!==meta.reportDate||ctx.cik!==expected["dei:EntityCentralIndexKey"])continue;
    let val=boundedText(e);
    if(attr(e,"continuedAt")||attr(e,"xsi:nil")==="true")val=null;
    if(val!==null){
      if(concept==="dei:EntityCentralIndexKey")val=canonicalCik(val);
      else if(concept==="dei:DocumentPeriodEndDate"){const format=attr(e,"format");const resolved=standardName(e,format??"");val=format&&!resolved?null:identityDate(val,resolved);}
    }
    if(!result.has(concept))result.set(concept,new Set());
    result.get(concept)!.add(val);
  }
  return Object.entries(expected).every(([k,v])=>result.get(k)?.size===1&&result.get(k)?.has(v));
}
const dimensions=new Set(["us-gaap:StatementBusinessSegmentsAxis","us-gaap:StatementGeographicalAxis","us-gaap:ProductOrServiceAxis","srt:StatementGeographicalAxis","srt:ProductOrServiceAxis","ifrs-full:OperatingSegmentsAxis","ifrs-full:GeographicalAreasAxis","ifrs-full:ProductsAndServicesAxis"]);
const metrics:Record<string,{label:string;instant?:boolean}>={
  "us-gaap:RevenueFromContractWithCustomerExcludingAssessedTax":{label:"Revenue excluding assessed tax"},
  "us-gaap:RevenueFromContractWithCustomerIncludingAssessedTax":{label:"Revenue including assessed tax"},
  "us-gaap:Revenues":{label:"Revenue"},"us-gaap:SalesRevenueNet":{label:"Net sales revenue"},
  "us-gaap:SalesRevenueGoodsNet":{label:"Net goods sales revenue"},"us-gaap:SalesRevenueServicesNet":{label:"Net service sales revenue"},
  "us-gaap:OperatingIncomeLoss":{label:"Operating income (loss)"},"us-gaap:ProfitLoss":{label:"Profit (loss)"},
  "us-gaap:NetIncomeLoss":{label:"Net income (loss)"},"us-gaap:SegmentProfitLoss":{label:"Segment profit (loss)"},
  "us-gaap:GrossProfit":{label:"Gross profit"},"us-gaap:CostOfRevenue":{label:"Cost of revenue"},
  "us-gaap:Assets":{label:"Assets",instant:true},"us-gaap:DepreciationDepletionAndAmortization":{label:"Depreciation, depletion and amortization"},
  "us-gaap:PaymentsToAcquirePropertyPlantAndEquipment":{label:"Payments to acquire property, plant and equipment"},
  "ifrs-full:Revenue":{label:"Revenue"},"ifrs-full:ProfitLoss":{label:"Profit (loss)"},
  "ifrs-full:ProfitLossFromOperatingActivities":{label:"Operating profit (loss)"},"ifrs-full:Assets":{label:"Assets",instant:true},
  "ifrs-full:DepreciationAndAmortisationExpense":{label:"Depreciation and amortisation expense"},
};
function numericFact(e:Element):number|null{
  const raw=boundedText(e);
  if(raw===null||attr(e,"continuedAt")||attr(e,"xsi:nil")==="true")return null;
  const formatRaw=attr(e,"format"), format=formatRaw?standardName(e,formatRaw):null;
  const dot=/^ixt:(?:num-dot-decimal|numdotdecimal|numcommadot|numspacedot)$/;
  const comma=/^ixt:(?:num-comma-decimal|numcommadecimal|numdotcomma|numspacecomma)$/;
  let literal=raw;
  if(formatRaw&&!format)return null;
  if(format&&dot.test(format)){
    if(!/^(?:\d+|\d{1,3}(?:,\d{3})+|\d{1,3}(?: \d{3})+)(?:\.\d+)?$/.test(raw))return null;
    literal=raw.replace(/[, ]/g,"");
  }else if(format&&comma.test(format)){
    if(!/^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?: \d{3})+)(?:,\d+)?$/.test(raw))return null;
    literal=raw.replace(/[. ]/g,"").replace(",",".");
  }else if(format&&/^ixt:(?:numdash|zero-dash|zerodash|fixed-zero)$/.test(format)){
    if(!/^[-–—−]$/.test(raw))return null;
    literal="0";
  }else if(format||!/^\d+(?:\.\d+)?$/.test(raw))return null;
  const scale=attr(e,"scale")??"0",sign=attr(e,"sign")??"";
  if(!/^-?\d{1,2}$/.test(scale)||Math.abs(Number(scale))>12||!["","-"].includes(sign))return null;
  const n=Number(literal)*10**Number(scale)*(sign==="-"?-1:1);
  return Number.isFinite(n)&&Math.abs(n)<=Number.MAX_SAFE_INTEGER?n:null;
}
function segmentEvidence(elements:Element[],contexts:Map<string,Context|null>,units:Map<string,string|null>,meta:SecFilingContentMetadata):SecFilingContentEvidence["segments"]{
  const facts=new Map<string,SecSegmentRecord|null>();
  let skipped=0;
  const cik=canonicalCik(meta.cik);
  for(const e of elements){
    if(canonicalTag(e)!=="ix:nonFraction")continue;
    const concept=standardName(e,attr(e,"name")??"");
    if(!concept||!Object.hasOwn(metrics,concept))continue;
    const ctx=contexts.get(attr(e,"contextRef")??"");
    if(!ctx||ctx.cik!==cik||ctx.end!==meta.reportDate||ctx.members.length!==1||!dimensions.has(ctx.members[0].dimension))continue;
    const metric=metrics[concept];
    const span=ctx.start===null?null:(date(ctx.end)!-date(ctx.start)!)/DAY+1;
    // Keep only the filing year, not quarter comparisons or multidimensional cross-tab subtotals.
    if(metric.instant?span!==null:span===null||span<330||span>400)continue;
    const value=numericFact(e),unit=units.get(attr(e,"unitRef")??"");
    if(value===null||!unit){skipped++;continue}
    const member=ctx.members[0];
    const decimals=attr(e,"decimals");
    const record={concept,metric:metric.label,dimension:member.dimension,member:member.member,unit,value,periodStart:ctx.start,periodEnd:ctx.end,contextRef:attr(e,"contextRef"),memberNamespace:member.memberNamespace,decimals:decimals&&/^(?:INF|-?\d{1,2})$/.test(decimals)?decimals:null};
    const identity=JSON.stringify([concept,member.dimension,member.memberNamespace,member.member.split(":")[1],unit,ctx.start,ctx.end]);
    if(facts.has(identity)){
      const old=facts.get(identity);
      if(old&&old.value!==value){facts.set(identity,null);skipped++;}
    }else facts.set(identity,record);
  }
  const all=[...facts.values()].filter((r):r is SecSegmentRecord=>r!==null).sort((a,b)=>a.dimension.localeCompare(b.dimension)||a.member.localeCompare(b.member)||a.concept.localeCompare(b.concept));
  const records=all.slice(0,MAX_RECORDS);
  const scope="Single explicitly dimensioned standard XBRL facts for the latest reporting year; currencies remain as filed. Different concepts and dimensions can overlap and must not be summed. Custom concepts, typed or combined dimensions, labels from linkbases, and reconciled totals are not extracted.";
  return {status:!records.length?"unavailable":skipped||all.length>MAX_RECORDS?"partial":"ok",reason:!records.length?"No supported segment facts were verified. This does not establish an absence of segments. "+scope:(skipped||all.length>MAX_RECORDS?"Some unsupported, conflicting or excess records were omitted. ":"")+scope,records};
}
type Block={text:string;linked:boolean};
function narrativeBlocks(root:ReturnType<typeof parseDocument>):Block[]{
  const blocks:Block[]=[];
  let buffer="",linked=false;
  function flush(){const text=normalized(buffer);if(text)blocks.push({text,linked});buffer="";linked=false;}
  const skipTags=new Set(["head","script","style","template","noscript","svg","table","iframe","object","canvas"]);
  const blockTags=new Set(["h1","h2","h3","h4","h5","h6","p","div","li","br","hr","article","section","blockquote","header","footer","dt","dd","pre"]);
  type Entry={n:Child;exit?:boolean;link:boolean};
  const stack:Entry[]=root.children.map(n=>({n,link:false})).reverse();
  while(stack.length){
    const {n,exit,link}=stack.pop()!;
    if(n.type==="text"){buffer+=n.data.slice(0,4096);linked||=link;if(buffer.length>4096)flush();continue;}
    if(!DomUtils.isTag(n))continue;
    const name=tag(n);
    if(exit){flush();continue}
    const style=attr(n,"style")??"";
    if(skipTags.has(name)||["ix:header","ix:hidden"].includes(canonicalTag(n))||attr(n,"hidden")!==undefined||attr(n,"aria-hidden")==="true"||/(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(style)){flush();continue;}
    if(blockTags.has(name)){flush();stack.push({n,link,exit:true});}
    const nextLink=link||(name==="a"&&!!attr(n,"href"));
    for(let i=n.children.length-1;i>=0;i--)stack.push({n:n.children[i],link:nextLink});
  }
  flush();return blocks;
}
const sectionLabels:Record<NarrativeId,string>={business:"Business",risks:"Risk factors",management:"Management discussion",governance:"Governance"};
function cleanHeading(v:string):string{return normalized(v).replace(/[’‘]/g,"'").replace(/["“”]/g,"").replace(/[.\s]+$/,"").toLowerCase();}
function classifyHeading(v:string,form:string,item3:boolean):NarrativeId|null{
  const h=cleanHeading(v).replace(/^item\s+(\d+[a-z]?)(?:[.\s:–—-]+)\s*/,"item $1 ");
  if(form==="10-K"){
    if(/^item 1 (?:description of )?business$/.test(h))return "business";
    if(/^item 1a risk factors$/.test(h))return "risks";
    if(/^item 7 management'?s discussion and analysis(?: of financial condition and results of operations)?$/.test(h))return "management";
    if(/^item 10 directors,? executive officers(?:,? and|,) corporate governance$/.test(h))return "governance";
  }else{
    if(/^item 4 (?:information on the company|information about the company)$/.test(h))return "business";
    if(/^item 3\s*d[.\s:–—-]+(?:key information[–—:\s-]+)?risk factors$/.test(h)||item3&&/^d[.\s:–—-]+risk factors$/.test(h))return "risks";
    if(/^item 5 operating and financial review and prospects$/.test(h))return "management";
    if(/^item 6 directors,? senior management(?:,? and|,) employees$/.test(h))return "governance";
  }
  return null;
}
const probableHeading=(b:Block)=>!b.linked&&b.text.length<=160&&/^item\s+\d+[a-z]?(?:[.\s:–—-]|$)/i.test(b.text);
function truncate(text:string,limit:number):string{
  if(text.length<=limit)return text;
  const pos=text.lastIndexOf(" ",limit);
  return text.slice(0,pos>limit/2?pos:limit).trimEnd()+"…";
}
function narrativeEvidence(root:ReturnType<typeof parseDocument>,form:string):SecFilingContentEvidence["narratives"]{
  const blocks=narrativeBlocks(root);
  const headings:{id:NarrativeId|null;index:number;next:number;label:string}[]=[];
  let item3=false;
  for(let i=0;i<blocks.length;i++){
    const b=blocks[i];
    if(b.linked||b.text.length>160)continue;
    let s=b.text,next=i+1;
    if(/^item\s+\d+[a-z]?[.\s:–—-]*$/i.test(s)&&blocks[next]&&!blocks[next].linked&&blocks[next].text.length<=100&&!probableHeading(blocks[next])){s+=" "+blocks[next].text;next++;}
    const id=classifyHeading(s,form,item3);
    const boundary=id!==null||probableHeading(b);
    if(boundary){
      headings.push({id,index:i,next,label:s});
      if(/^item\s+3[.\s:–—-]+key information$/i.test(s))item3=true;
      else if(/^item\s+\d+/i.test(s)&&!/^item\s+3(?:[.\s:dD]|$)/i.test(s))item3=false;
      i=next-1;
    }
  }
  const found=new Map<NarrativeId,{section:SecNarrativeSection;length:number}>();
  for(let i=0;i<headings.length;i++){
    const h=headings[i];if(!h.id)continue;
    const end=headings[i+1]?.index??blocks.length;
    let prose="",length=0;
    for(let j=h.next;j<end;j++){
      const text=blocks[j].text;
      // Skip page numbers, very short isolated subheadings and TOC links rather than inventing content.
      if(blocks[j].linked&&text.length<120||text.length<25||!/[A-Za-z]{4}/.test(text))continue;
      length+=text.length;
      if(prose.length<1000)prose+=(prose?" ":"")+text;
      if(length>=2000)break;
    }
    if(prose.length<120||!/\w[.!?](?:\s|$)/.test(prose))continue;
    const previous=found.get(h.id);
    if(!previous||length>=previous.length)found.set(h.id,{section:{id:h.id,label:sectionLabels[h.id],heading:h.label,excerpt:truncate(prose,700)},length});
  }
  const sections=(Object.keys(sectionLabels) as NarrativeId[]).flatMap(id=>found.has(id)?[found.get(id)!.section]:[]);
  return {status:sections.length===4?"ok":sections.length?"partial":"unavailable",reason:sections.length?"Bounded issuer-written excerpts from recognized annual-report section headings. Read the linked source for full context, risk detail, qualifications and incorporated-by-reference governance. No AI interpretation.":"Recognized substantive section text was not verified; some reports use different headings or incorporate material by reference.",sections};
}
/** Parse one trusted SEC archive document. The returned observations describe only this filing; all calculations and rankings remain unchanged. */
export function parseSecFilingContent(html:string,metadata:SecFilingContentMetadata,retrievedAt:string):SecFilingContentEvidence{
  if(!validMetadata(metadata,retrievedAt))return unavailable("Annual filing metadata or SEC archive identity was invalid.");
  try{
    const tree=parseTree(html);
    if(!tree)return unavailable("The filing exceeded the bounded content or structure limit, or was empty.",metadata,retrievedAt);
    const contexts=new Map<string,Context|null>(),units=new Map<string,string|null>();
    for(const e of tree.elements){
      const name=canonicalTag(e);
      if(name==="xbrli:context")register(contexts,attr(e,"id"),parseContext(e));
      else if(name==="xbrli:unit")register(units,attr(e,"id"),parseCurrency(e));
    }
    if(!verifiedIdentity(tree.elements,contexts,metadata))return unavailable("Inline XBRL filing issuer, annual form and reporting-period identity could not be verified.",metadata,retrievedAt);
    const narratives=narrativeEvidence(tree.root,metadata.form),segments=segmentEvidence(tree.elements,contexts,units,metadata);
    const status:EvidenceStatus=narratives.status==="ok"&&segments.status==="ok"?"ok":narratives.status==="unavailable"&&segments.status==="unavailable"?"unavailable":"partial";
    return {status,source:"SEC EDGAR annual report",sourceUrl:metadata.url,cik:canonicalCik(metadata.cik),accession:metadata.accession,form:metadata.form,filed:metadata.filed,asOf:metadata.reportDate,retrievedAt,reason:"Issuer-reported annual filing evidence, not a prediction or recommendation. Coverage is document- and taxonomy-dependent.",narratives,segments};
  }catch{return unavailable("The annual filing could not be parsed safely.",metadata,retrievedAt)}
}
