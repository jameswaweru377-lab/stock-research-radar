/** Strict research adapter. An issuer may have several classes. Reject ambiguous ticker histories. */
const ny=new Intl.DateTimeFormat("en-CA",{timeZone:"America/New_York",year:"numeric",month:"2-digit",day:"2-digit"});
const validDay=d=>typeof d==="string"&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d;
export function issuerAt(listings,symbol,date){
 const rows=listings.filter(x=>x.symbol===symbol);
 if(rows.length!==1)return null;
 const x=rows[0];
 return validDay(date)&&typeof x.securityId==="string"&&x.securityId.trim()&&
   typeof x.shareClass==="string"&&x.shareClass.trim()&&x.cik!=="0000000000"&&/^\d{10}$/.test(x.cik)&&validDay(x.from)&&validDay(x.through)&&x.from<=date&&date<=x.through?x:null;
}
export function qualityAt({facts,listings},date){
 const result=Object.create(null);
 for(const {symbol} of listings){
  const issuer=issuerAt(listings,symbol,date);
  if(!issuer)continue;
  const versions=new Map();
  for(const r of facts){
   if(r.cik!==issuer.cik||r.taxonomy!=="us-gaap"||r.unit!=="USD"||r.concept!=="NetIncomeLoss"||
      !/^\d{10}-\d{2}-\d{6}$/.test(r.accession)||!Number.isFinite(r.value)||!validDay(r.start)||!validDay(r.end))continue;
   const at=Date.parse(r.accepted),span=(Date.parse(r.end)-Date.parse(r.start))/86400000;
   if(!Number.isFinite(at)||!validDay(r.accepted.slice(0,10))||!/(Z|[+-]\d\d:\d\d)$/.test(r.accepted)||ny.format(at)>=date||r.end>ny.format(at)||span<75||span>104)continue;
   const old=versions.get(r.end);
   if(!old||at>old.at)versions.set(r.end,{...r,at});
   else if(at===old.at&&r.value!==old.value)old.conflict=true;
  }
  const q=[...versions.values()].sort((a,b)=>b.end.localeCompare(a.end)).slice(0,4);
  if(q.length!==4||Date.parse(date)-Date.parse(q[0].end)>180*86400000||
     q.some((r,i)=>r.conflict||i&&Date.parse(q[i-1].start)-Date.parse(r.end)!==86400000))continue;
  const netIncomeTtm=q.reduce((s,r)=>s+r.value,0);
  result[symbol]={profitable:netIncomeTtm>0,netIncomeTtm,asOf:q[0].end,accessions:q.map(r=>r.accession)};
 }
 return result;
}
export function exitReturn(entry,exit,payout=null){
 if(!Number.isFinite(entry)||entry<=0)return null;
 const value=payout!==null?payout:exit;
 return Number.isFinite(value)&&(value>0||value===0&&payout===0)?value/entry-1:null;
}
