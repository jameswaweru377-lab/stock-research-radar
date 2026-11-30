import {DomUtils,parseDocument,QuoteType,Tokenizer} from "htmlparser2";

/**
 * SEC EDGAR public Ownership XML, Table I only. The archived XML is selected
 * exclusively from validated issuer submissions, never from a user-supplied URL.
 * SEC ownership schema: https://www.sec.gov/files/info/edgar/ownershipxmltechspec-v3.pdf
 * The form's reporting owners and securities rows are separate: a joint filing
 * does not prove every owner holds each reported share. Codes are as filed.
 */
export type InsiderForm = "3"|"3/A"|"4"|"4/A"|"5"|"5/A";
export type InsiderFilingPlan = {cik:string;accession:string;form:InsiderForm;filed:string;reportDate:string|null;url:string};
export type InsiderFilingPlans = {status:"ok"|"partial"|"unavailable";plans:InsiderFilingPlan[];reason:string};
export type InsiderReportingOwner = {cik:string;name:string;isDirector:boolean|null;isOfficer:boolean|null;isTenPercentOwner:boolean|null;isOther:boolean|null;officerTitle:string|null};
export type InsiderHolding = {id:string;securityTitle:string;sharesOwnedAfter:string|null;directIndirect:"D"|"I"|null;natureOfOwnership:string|null;footnotes:string[]};
export type InsiderTransaction = InsiderHolding & {date:string;deemedExecutionDate:string|null;code:string;transactionFormType:"4"|"5"|null;acquiredDisposed:"A"|"D"|null;shares:string|null;pricePerShare:string|null;equitySwapInvolved:boolean|null;transactionTimeliness:string|null};
export type InsiderFilingEvidence = {
  status:"ok"|"partial"|"unavailable";source:"SEC EDGAR ownership XML";cik:string;form:InsiderForm;filed:string;reportDate:string|null;asOf:string|null;accession:string;sourceUrl:string;retrievedAt:string|null;originalSubmissionDate:string|null;
  issuerName:string|null;rule10b5OneReported:boolean|null;owners:InsiderReportingOwner[];transactions:InsiderTransaction[];holdings:InsiderHolding[];derivativeRows:number;footnoteCount:number;reason:string;
};
const forms = new Set<string>(["3","3/A","4","4/A","5","5/A"]);
const isForm = (v:unknown):v is InsiderForm => typeof v === "string" && forms.has(v);
const isRecord = (v:unknown):v is Record<string,unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const dayMs=86_400_000;
const maxRows=150;
const maxXMLBytes=512*1024;
const maxRecent=3000;
const maxPlans=2;
const lookbackDays=730;
const cik = (v:unknown):string|null => (typeof v === "string"||typeof v === "number") && /^\d{1,10}$/.test(String(v)) && Number(v)>0?String(v).padStart(10,"0"):null;
const day = (v:unknown):v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(v+"T00:00:00Z")) && new Date(v+"T00:00:00Z").toISOString().slice(0,10)===v;
const accessionOK = (v:unknown):v is string => typeof v==="string" && /^\d{10}-\d{2}-\d{6}$/.test(v) && Number(v.slice(0,10))>0;
const instant = (v:unknown):v is string => typeof v==="string" && day(v.slice(0,10)) && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,9})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(v) && Number.isFinite(Date.parse(v));
const rawDoc = (v:unknown):string|null => {
 if(typeof v!=="string")return null;
 // SEC transformed ownership HTML paths use xslF345Xnn/filename.xml. Request the
 // raw sibling XML instead, not the transformed display, with no guessing.
 const m=/^(?:xslF345X\d{2}\/)?([A-Za-z0-9][A-Za-z0-9_.-]{0,127}\.xml)$/.exec(v);
 return m&&!m[1].includes("..")?m[1]:null;
};
function rawUrl(issuerCik:string,accession:string,filename:string){return `https://www.sec.gov/Archives/edgar/data/${Number(issuerCik)}/${accession.replaceAll("-","")}/${filename}`;}

/** Latest matching filings only, with amendment accessions retained separately. */
export function planInsiderFilings(payload:unknown,expectedCik:string,now=new Date(),limit=maxPlans):InsiderFilingPlans{
 const unavailable=(reason:string):InsiderFilingPlans=>({status:"unavailable",plans:[],reason});
 const issuerCik=cik(expectedCik);
 if(!issuerCik||!Number.isFinite(+now)||!isRecord(payload)||cik(payload.cik)!==issuerCik||!isRecord(payload.filings)||!isRecord(payload.filings.recent))return unavailable("Issuer submissions are not verified.");
 const recent=payload.filings.recent;
 const f=recent.form,a=recent.accessionNumber,d=recent.filingDate,p=recent.primaryDocument,r=recent.reportDate,t=recent.acceptanceDateTime;
 if(!Array.isArray(f)||!Array.isArray(a)||!Array.isArray(d)||!Array.isArray(p)||[a,d,p].some(v=>v.length!==f.length)||r!==undefined&&(!Array.isArray(r)||r.length!==f.length)||t!==undefined&&(!Array.isArray(t)||t.length!==f.length))return unavailable("Required SEC submissions columns are missing or misaligned.");
 const today=now.toISOString().slice(0,10),minimum=new Date(Date.parse(today)-lookbackDays*dayMs).toISOString().slice(0,10);
 const bound=Number.isSafeInteger(limit)&&limit>0?Math.min(maxPlans,limit):maxPlans;
 const selected=new Map<string,InsiderFilingPlan>(),conflicts=new Set<string>();
 const observedForms=new Map<string,unknown>();
 let partial=f.length>maxRecent;
 for(let i=0;i<Math.min(f.length,maxRecent);i++){
  const form=f[i],accession=a[i],filed=d[i],document=rawDoc(p[i]),reportDate=Array.isArray(r)?r[i]:null,accepted=Array.isArray(t)?t[i]:null;
  if(accessionOK(accession)){
   if(observedForms.has(accession)&&observedForms.get(accession)!==form)conflicts.add(accession);
   else observedForms.set(accession,form);
  }
  if(!isForm(form))continue;
  if(!day(filed)||filed>today||!accessionOK(accession)){if(accessionOK(accession))conflicts.add(accession);partial=true;continue}
  if(filed<minimum)continue;
  if(!document||reportDate!=null&&reportDate!==""&&(!day(reportDate)||reportDate>filed)||accepted!=null&&accepted!==""&&(!instant(accepted)||Date.parse(accepted)>+now)){conflicts.add(accession);partial=true;continue}
  const item:InsiderFilingPlan={cik:issuerCik,accession,form,filed,reportDate:day(reportDate)?reportDate:null,url:rawUrl(issuerCik,accession,document)};
  const previous=selected.get(accession);
  if(previous&&JSON.stringify(previous)!==JSON.stringify(item)){conflicts.add(accession);partial=true}
  else if(!previous)selected.set(accession,item);
 }
 if([...selected.keys()].some(a=>conflicts.has(a)))partial=true;
 const ordered=[...selected.values()].filter(v=>!conflicts.has(v.accession)).sort((x,y)=>y.filed.localeCompare(x.filed)||y.accession.localeCompare(x.accession));
 const plans=ordered.slice(0,bound);
 partial||=ordered.length>bound;
 return {status:partial?"partial":"ok",plans,reason:`Recent issuer submissions only; at most ${bound} raw ownership XML filings from the previous ${lookbackDays} days. ${plans.length?"Selected latest available verified filing metadata, including amendments as separate accessions.":"No qualifying raw XML links found; this does not establish absence of insider activity."}${partial?" Some filings were invalid, conflicting or outside the bounded selection.":""}`};
}

function validPlan(p:InsiderFilingPlan,checkedAt:string){
 if(typeof p.url!=="string"||cik(p.cik)!==p.cik||!accessionOK(p.accession)||!isForm(p.form)||!day(p.filed)||p.filed>checkedAt.slice(0,10)||p.reportDate!==null&&(!day(p.reportDate)||p.reportDate>p.filed))return false;
 const filename=p.url.split("/").at(-1);
 return rawDoc(filename)===filename&&p.url===rawUrl(p.cik,p.accession,filename!);
}

// htmlparser2 is a forgiving parser. Its tokenizer provides independent tag
// and attribute callbacks, so reject malformed tag nesting/implicit closes,
// duplicate/unquoted attributes, multiple roots and DTD declarations before
// using the DOM. Never execute stylesheets, DTDs, scripts or external entities.
function validStructure(xml:string):boolean{
 if(Buffer.byteLength(xml,"utf8")>maxXMLBytes||/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(xml))return false;
 const names:string[]=[],attrs=new Set<string>();let roots=0,tags=0,valid=true,opening=false;
 const reject=()=>{valid=false};
 const entitiesValid=(text:string)=>!/&(?!(?:amp|lt|gt|apos|quot|#[0-9]{1,8}|#x[0-9a-fA-F]{1,6});)/.test(text);
 const pop=()=>{if(!names.length)reject();else names.pop()};
 try{
  const tokenizer=new Tokenizer({xmlMode:true,decodeEntities:false},{
   onopentagname(start,end){if(opening||++tags>15_000||names.length>=40)reject();const name=xml.slice(start,end);if(!/^[A-Za-z_][\w:.-]*$/.test(name))reject();if(!names.length&&++roots!==1)reject();names.push(name);attrs.clear();opening=true},
   onattribname(start,end){const name=xml.slice(start,end);if(!opening||attrs.has(name)||! /^[A-Za-z_][\w:.-]*$/.test(name))reject();attrs.add(name)},
   onattribdata(start,end){if(!entitiesValid(xml.slice(start,end)))reject()},onattribentity(){},onattribend(quote){if(quote!==QuoteType.Single&&quote!==QuoteType.Double)reject()},
   onopentagend(){if(!opening)reject();opening=false},
   onselfclosingtag(){if(!opening)reject();opening=false;pop()},
   onclosetag(start,end){const closeEnd=xml.indexOf(">",end);if(opening||names.at(-1)!==xml.slice(start,end)||xml.slice(start-2,start)!=="</"||closeEnd===-1||!/^\s*$/.test(xml.slice(end,closeEnd)))reject();pop()},
   ondeclaration:reject,
   onprocessinginstruction(start,end){if(names.length||roots||!/^xml(?:-stylesheet)?\s/i.test(xml.slice(start,end)))reject()},
   oncomment(start,end){if(xml.slice(end-2,end+1)!=="-->"||xml.slice(start,end-2).includes("--"))reject()},oncdata(_start,end){if(!names.length||xml.slice(end-2,end+1)!=="]]>")reject()},
   ontext(start,end){const value=xml.slice(start,end);if(!entitiesValid(value)||!names.length&&!/^[\s\uFEFF]*$/.test(value))reject()},ontextentity(){if(!names.length)reject()},
   onend(){if(names.length||opening||roots!==1)reject()},
  });
  tokenizer.write(xml);tokenizer.end();
 }catch{return false}
 return valid;
}

type Element=Parameters<typeof DomUtils.getAttributeValue>[0];
function kids(el:Element|undefined,name:string):Element[]{return el?.children.filter(DomUtils.isTag).filter(x=>x.name===name)??[]}
function child(el:Element|undefined,name:string,required=false):Element|undefined{
 const list=kids(el,name);if(list.length>1||required&&list.length!==1)throw Error("Invalid ownership hierarchy");return list[0];
}
function scalar(el:Element|undefined,max=250):string|null{
 if(!el)return null;
 if(el.children.some(DomUtils.isTag))throw Error("Unexpected nested scalar");
 const value=DomUtils.textContent(el).trim();
 if(!value)return null;
 if(value.length>max||/[\u0000-\u001f\u007f]/.test(value))throw Error("Invalid ownership scalar");
 return value;
}
function field(el:Element|undefined,name:string,max?:number){return scalar(child(el,name),max)}
function value(el:Element|undefined,name:string,max?:number){return field(child(el,name),"value",max)}
function required(v:string|null){if(v===null)throw Error("Missing required ownership field");return v}
function decimal(v:string|null){if(v===null)return null;if(!/^\d{1,16}(?:\.\d{1,12})?$/.test(v))throw Error("Invalid reported decimal");return v}
function boolean(v:string|null){if(v===null)return null;if(["1","true"].includes(v))return true;if(["0","false"].includes(v))return false;throw Error("Invalid reported boolean")}
function enumValue<T extends string>(v:string|null,values:readonly T[]):T|null{if(v===null)return null;if(!(values as readonly string[]).includes(v))throw Error("Invalid reported code");return v as T}
function boundedDate(v:string|null,latest:string,requiredField=false){if(v===null&&!requiredField)return null;if(!day(v)||v>latest)throw Error("Invalid ownership date");return v}
const footnoteId=(v:unknown):v is string=>typeof v==="string"&&/^F\d{1,4}$/.test(v);
function owner(el:Element):InsiderReportingOwner{
 const id=child(el,"reportingOwnerId",true),relationship=child(el,"reportingOwnerRelationship");
 const ownerCik=cik(field(id,"rptOwnerCik",10));if(!ownerCik)throw Error("Invalid reporting owner identity");
 return {cik:ownerCik,name:required(field(id,"rptOwnerName",150)),isDirector:boolean(field(relationship,"isDirector")),isOfficer:boolean(field(relationship,"isOfficer")),isTenPercentOwner:boolean(field(relationship,"isTenPercentOwner")),isOther:boolean(field(relationship,"isOther")),officerTitle:field(relationship,"officerTitle",150)};
}
function sharedRow(el:Element,id:string,notes:Set<string>):InsiderHolding{
 const post=child(el,"postTransactionAmounts"),nature=child(el,"ownershipNature");
 const ids=DomUtils.findAll(x=>x.name==="footnoteId",el.children).map(x=>DomUtils.getAttributeValue(x,"id"));
 if(ids.some(v=>!footnoteId(v)||!notes.has(v)))throw Error("Unverified footnote reference");
 return {id,securityTitle:required(value(el,"securityTitle",250)),sharesOwnedAfter:decimal(value(post,"sharesOwnedFollowingTransaction")),directIndirect:enumValue(value(nature,"directOrIndirectOwnership"),["D","I"] as const),natureOfOwnership:value(nature,"natureOfOwnership",300),footnotes:[...new Set(ids as string[])]};
}
function transaction(el:Element,id:string,notes:Set<string>,filed:string):InsiderTransaction{
 const shared=sharedRow(el,id,notes),coding=child(el,"transactionCoding",true),amount=child(el,"transactionAmounts",true),code=field(coding,"transactionCode",1);
 if(code===null||! /^[A-Z]$/.test(code))throw Error("Invalid transaction code");
 const timeliness=value(el,"transactionTimeliness",1);
 if(timeliness!==null&&!/^[A-Z]$/.test(timeliness))throw Error("Invalid transaction timeliness");
 return {...shared,date:boundedDate(value(el,"transactionDate"),filed,true)!,deemedExecutionDate:boundedDate(value(el,"deemedExecutionDate"),filed),code,transactionFormType:enumValue(field(coding,"transactionFormType"),["4","5"] as const),equitySwapInvolved:boolean(field(coding,"equitySwapInvolved")),transactionTimeliness:timeliness,shares:decimal(value(amount,"transactionShares")),pricePerShare:decimal(value(amount,"transactionPricePerShare")),acquiredDisposed:enumValue(value(amount,"transactionAcquiredDisposedCode"),["A","D"] as const)};
}

/**
 * The caller fetches exactly the planned SEC URL through its authenticated,
 * bounded gateway, then provides the XML text with completion timestamp.
 * No trades or holdings are inferred, aggregated, or used as score inputs.
 */
export function normalizeInsiderFiling(xml:string,plan:InsiderFilingPlan,retrievedAt:string,now=new Date()):InsiderFilingEvidence{
 const verifiedTime=instant(retrievedAt)&&Number.isFinite(+now)&&Date.parse(retrievedAt)<=+now?retrievedAt:null;
 const base={source:"SEC EDGAR ownership XML" as const,cik:plan.cik,form:plan.form,filed:plan.filed,reportDate:plan.reportDate,asOf:null,accession:plan.accession,sourceUrl:plan.url,retrievedAt:verifiedTime,originalSubmissionDate:null,issuerName:null,rule10b5OneReported:null,owners:[],transactions:[],holdings:[],derivativeRows:0,footnoteCount:0};
 const unavailable=(reason:string):InsiderFilingEvidence=>({...base,status:"unavailable",reason,sourceUrl:verifiedTime&&validPlan(plan,verifiedTime)?plan.url:""});
 if(!verifiedTime||!validPlan(plan,verifiedTime)||typeof xml!=="string"||!validStructure(xml))return unavailable("The filing URL, timestamps or XML structure could not be verified.");
 try{
  const doc=parseDocument(xml,{xmlMode:true,decodeEntities:true});
  const roots=doc.children.filter(DomUtils.isTag);if(roots.length!==1||roots[0].name!=="ownershipDocument")return unavailable("Not a verified ownership XML document.");
  const root=roots[0],issuer=child(root,"issuer",true),reportedCik=cik(field(issuer,"issuerCik",10)),form=field(root,"documentType",3),reportDate=boundedDate(field(root,"periodOfReport"),plan.filed,true)!;
  if(reportedCik!==plan.cik||form!==plan.form||plan.reportDate!==null&&plan.reportDate!==reportDate)return unavailable("Issuer CIK, document form or reporting period disagrees with SEC filing metadata.");
  const issuerName=field(issuer,"issuerName",150);
  const rule10b5OneReported=boolean(field(root,"aff10b5One"));
  const originalSubmissionDate=boundedDate(field(root,"dateOfOriginalSubmission"),plan.filed);
  let partial=plan.form.endsWith("/A")&&!originalSubmissionDate||!plan.form.endsWith("/A")&&!!originalSubmissionDate;
  const ownerElements=kids(root,"reportingOwner");if(!ownerElements.length||ownerElements.length>10)return unavailable("Reporting owner count is invalid.");
  const owners=ownerElements.map(owner);if(new Set(owners.map(o=>o.cik)).size!==owners.length)return unavailable("Conflicting reporting owner identities.");
  const footnotes=kids(child(root,"footnotes"),"footnote");if(footnotes.length>250)return unavailable("Filing footnotes exceed the bounded parser limit.");
  const notes=new Set<string>();for(const f of footnotes){const id=DomUtils.getAttributeValue(f,"id");if(!footnoteId(id)||notes.has(id))return unavailable("Invalid or conflicting footnote identifiers.");notes.add(id)}
  const table=child(root,"nonDerivativeTable"),derivatives=child(root,"derivativeTable");
  const transactionRows=kids(table,"nonDerivativeTransaction"),holdingRows=kids(table,"nonDerivativeHolding");
  const derivativeRows=kids(derivatives,"derivativeTransaction").length+kids(derivatives,"derivativeHolding").length;
  const transactions:InsiderTransaction[]=[],holdings:InsiderHolding[]=[];
  partial||=transactionRows.length+holdingRows.length>maxRows;
  for(let i=0;i<Math.min(maxRows,transactionRows.length);i++)try{
   if(plan.form.startsWith("3")){partial=true;continue}
   const row=transaction(transactionRows[i],plan.accession+":transaction:"+i,notes,plan.filed);transactions.push(row);
   if(row.shares===null||row.acquiredDisposed===null||row.directIndirect===null||row.sharesOwnedAfter===null)partial=true;
  }catch{partial=true}
  for(let i=0;i<Math.min(maxRows-Math.min(maxRows,transactionRows.length),holdingRows.length);i++)try{
   const row=sharedRow(holdingRows[i],plan.accession+":holding:"+i,notes);holdings.push(row);
   if(row.sharesOwnedAfter===null||row.directIndirect===null)partial=true;
  }catch{partial=true}
  return {...base,status:partial?"partial":"ok",reportDate,asOf:reportDate,issuerName,originalSubmissionDate,rule10b5OneReported,owners,transactions,holdings,derivativeRows,footnoteCount:notes.size,
   reason:["As-filed SEC Table I non-derivative securities evidence, not verified open-market buying or selling. Reporting owners are shown separately; joint filings do not assign each row to each owner. Amendments remain separate and must be reconciled with the original filing. Quantities and price per share are exactly as reported; currency is not independently verified. Footnote references require the linked original filing for context. Derivative records are counted but not interpreted. No portfolio-wide ownership or total is established.",partial?"Some records or fields were missing, invalid or bounded.":"",transactions.length||holdings.length?"":"No qualifying non-derivative records retained; this does not prove absence of insider holdings or activity."].filter(Boolean).join(" ")};
 }catch{return unavailable("Ownership XML fields were missing, conflicting or malformed.")}
}
