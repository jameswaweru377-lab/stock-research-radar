/** Personal-use, bounded evidence. No values here feed research scores or replace SEC/Alpaca. */
export const finnhubCategories = ['profile','metrics','peers','eps-surprises','earnings-calendar','insider-transactions','insider-sentiment','quote','company-news','market-news','ipo-calendar'] as const;
export type FinnhubCategory = typeof finnhubCategories[number];
export const finnhubGroups = {
 company: ['profile','metrics','peers'],
 earnings: ['eps-surprises','earnings-calendar'],
 insiders: ['insider-transactions','insider-sentiment'],
 news: ['company-news','market-news'],
 market: ['quote','ipo-calendar'],
 ipos: ['ipo-calendar'],
} as const satisfies Record<string,readonly FinnhubCategory[]>;
export type FinnhubGroup = keyof typeof finnhubGroups;
export const isFinnhubGroup = (v: unknown):v is FinnhubGroup => typeof v==='string'&&Object.hasOwn(finnhubGroups,v);
export const validFinnhubSymbol = (v:unknown):v is string => typeof v==='string'&&/^[A-Z][A-Z0-9.-]{0,9}$/.test(v);

export type EvidenceField = {label:string;value:string|number|null;unit?:string};
export type FinnhubRow = {id:string;label:string;date:string|null;fields:EvidenceField[];url?:string};
export type FinnhubEvidenceStatus = 'ok'|'partial'|'stale'|'empty'|'unavailable'|'denied'|'quota'|'disabled';
export type FinnhubEvidence = {
 category:FinnhubCategory;source:'Finnhub';sourceUrl:string;status:FinnhubEvidenceStatus;
 asOf:string|null;retrievedAt:string|null;rows:FinnhubRow[];
};
type Parsed = Pick<FinnhubEvidence,'rows'|'asOf'> & {status:'ok'|'partial'|'stale'|'empty'};

export const finnhubDescriptions:Record<FinnhubCategory,{label:string;doc:string;note:string}> = {
 profile:{label:'Company profile',doc:'company-profile2',note:'Provider identity, reporting currency and IPO date. Profile update date, market-cap currency and share scale are not supplied.'},
 metrics:{label:'Basic financial metrics',doc:'company-basic-financials',note:'Finnhub ratios and returns, independent of SEC calculations. Snapshot metric dates are not provided unless shown. Dated ratios are as reported by Finnhub; not point-in-time backtest evidence.'},
 peers:{label:'Potential peers',doc:'company-peers',note:'Finnhub default sub-industry grouping. Suggestions only; current listings, business comparability and valuations are not independently verified.'},
 'eps-surprises':{label:'Quarterly EPS surprises',doc:'company-earnings',note:'Up to four quarters. EPS currency and accounting basis are not provided. Fiscal periods do not establish release dates; verify with SEC and issuer disclosures.'},
 'earnings-calendar':{label:'Earnings calendar',doc:'earnings-calendar',note:'14 days back and 14 ahead. Expected dates may change; provider EPS and revenue estimates/actuals are non-GAAP. Currency is unspecified.'},
 'insider-transactions':{label:'Insider transactions',doc:'insider-transactions',note:'Recent provider-reported filings; up to 100 returned by the source, 20 shown. Codes, signed share changes and reported prices do not establish open-market buying/selling. Verify SEC Forms 3, 4 and 5.'},
 'insider-sentiment':{label:'Insider sentiment',doc:'insider-sentiment',note:'Monthly share purchase ratio (MSPR), from -100 to 100, and net share change. Provider-derived historical indicator, not a forecast or score input.'},
 quote:{label:'Independent quote',doc:'quote',note:'US stock quote observation only, not a verified IEX/SIP session price. Over 15 minutes old is stale. No polling, session classification or substitution for Alpaca prices.'},
 'company-news':{label:'Issuer news',doc:'company-news',note:'Last seven days, up to 12 issuer-linked headlines and original article links; no article text or images. Not a verified material event or score input.'},
 'market-news':{label:'General market news',doc:'market-news',note:'Market-wide headlines, not specific to this stock. Up to 12 from the last seven days; no article text or images.'},
 'ipo-calendar':{label:'US IPO calendar',doc:'ipo-calendar',note:'Market-wide US listings, 14 days back and 14 ahead. Expected, filed, priced or withdrawn status, not a recommendation or guaranteed listing date. Currency not specified.'},
};
const record=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
const str=(v:unknown,max=200):string|null=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v)?v.trim():null;
const finite=(v:unknown):number|null=>typeof v==='number'&&Number.isFinite(v)&&Math.abs(v)<=1e16?v:null;
const nonnegative=(v:unknown):number|null=>{const n=finite(v);return n!==null&&n>=0?n:null};
const positive=(v:unknown):number|null=>{const n=finite(v);return n!==null&&n>0?n:null};
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const date=(v:unknown):v is string=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const utcDay=(now:Date)=>now.toISOString().slice(0,10);
export const finnhubDay=(now:Date,offset:number)=>utcDay(new Date(now.getTime()+offset*86400000));
const pastDate=(v:unknown,now:Date):v is string=>date(v)&&v<=utcDay(now);
const dateIn=(v:unknown,now:Date,from:number,to:number):v is string=>date(v)&&v>=finnhubDay(now,from)&&v<=finnhubDay(now,to);
const field=(label:string,value:EvidenceField['value'],unit?:string):EvidenceField=>({label,value,...(unit?{unit}:{})});
const row=(id:string,label:string,date:string|null,fields:EvidenceField[],url?:string):FinnhubRow=>({id,label,date,fields,...(url?{url}:{})});
const latest=(rows:FinnhubRow[])=>rows.map(r=>r.date).filter((d):d is string=>d!==null).sort().at(-1)??null;
const timestamp=(v:unknown,now:Date):string|null=>integer(v,1,Math.floor(now.getTime()/1000))?new Date(v*1000).toISOString():null;
function articleUrl(v:unknown):string|null {
 const candidate=str(v,2048);if(!candidate)return null;
 try{const u=new URL(candidate);return u.protocol==='https:'&&!u.username&&!u.password&&u.hostname.includes('.')&&!u.port&&!/^(?:localhost|\d+\.\d+\.\d+\.\d+)$/.test(u.hostname)?u.href:null}catch{return null}
}
function parsed(rows:FinnhubRow[],opts:{partial?:boolean;asOf?:string|null;stale?:boolean}={}):Parsed|null {
 if(!rows.length&&opts.partial)return null;
 return {status:opts.stale?'stale':opts.partial?'partial':rows.length?'ok':'empty',rows,asOf:opts.asOf===undefined?latest(rows):opts.asOf};
}
function listRows(raw:unknown,max:number,limit:number,parse:(r:unknown)=>FinnhubRow|null,sort?:(a:FinnhubRow,b:FinnhubRow)=>number):{rows:FinnhubRow[];partial:boolean}|null {
 if(!Array.isArray(raw)||raw.length>max)return null;
 const rows:FinnhubRow[]=[];const seen=new Map<string,string>();const conflicting=new Set<string>();let partial=false;
 for(const value of raw){
  const r=parse(value);if(!r){partial=true;continue}
  const identity=JSON.stringify(r);
  if(seen.has(r.id)){if(seen.get(r.id)!==identity){conflicting.add(r.id);partial=true}continue}
  seen.set(r.id,identity);rows.push(r);
 }
 const kept=rows.filter(r=>!conflicting.has(r.id));
 if(sort)kept.sort(sort);
 return {rows:kept.slice(0,limit),partial};
}
const latestFirst=(a:FinnhubRow,b:FinnhubRow)=>(b.date??'').localeCompare(a.date??'');
const hasData=(fields:EvidenceField[])=>fields.some(f=>f.value!==null);
function profile(raw:unknown,symbol:string,now:Date):Parsed|null {
 if(!record(raw)||raw.ticker!==symbol)return null;
 const name=str(raw.name);if(!name)return null;
 const currency=typeof raw.currency==='string'&&/^[A-Z]{3}$/.test(raw.currency)?raw.currency:null;
 return parsed([row(symbol,name,null,[field('Ticker',symbol),field('Exchange',str(raw.exchange)),field('Country of headquarters',str(raw.country,3)),field('Industry',str(raw.finnhubIndustry)),field('Reporting currency',currency),field('IPO date',pastDate(raw.ipo,now)?raw.ipo:null)])],{asOf:null});
}
const metricFields = [
 ['peTTM','P/E TTM','x'],['pbQuarterly','Price/book (quarterly)','x'],['psTTM','Price/sales TTM','x'],
 ['grossMarginTTM','Gross margin TTM','%'],['operatingMarginTTM','Operating margin TTM','%'],['netProfitMarginTTM','Net profit margin TTM','%'],
 ['roeTTM','ROE TTM','%'],['roaTTM','ROA TTM','%'],['currentRatioQuarterly','Current ratio (quarterly)','x'],['quickRatioQuarterly','Quick ratio (quarterly)','x'],
 ['totalDebt/totalEquityQuarterly','Total debt/equity (quarterly)','x'],['revenueGrowthTTMYoy','Revenue growth TTM YoY','%'],['epsGrowthTTMYoy','EPS growth TTM YoY','%'],
 ['dividendYieldIndicatedAnnual','Indicated annual dividend yield','%'],['52WeekPriceReturnDaily','52-week price return','%'],['beta','Beta',''],
] as const;
function metrics(raw:unknown,symbol:string,now:Date):Parsed|null {
 if(!record(raw)||raw.symbol!==symbol||raw.metricType!=='all'||!record(raw.metric))return null;
 const m=raw.metric;
 const fields:EvidenceField[]=metricFields.map(([k,label,unit])=>field(label,finite(m[k]),unit||undefined));
 // Price fields are only available for the authorized US-listed equity; never align them to a session.
 const rows=[row('snapshot','Current provider snapshot (date not supplied)',null,fields)];
 for(const [k,label] of [['52WeekHigh','52-week high'],['52WeekLow','52-week low']] as const){
  const value=positive(m[k]);
  if(value!==null)rows.push(row(k,label,pastDate(m[k+'Date'],now)?m[k+'Date'] as string:null,[field('Price',value,'USD (US listing)')]));
 }
 let partial=false;
 // Sampled documented ratio series. Series netMargin is a fraction, unlike the snapshot percentage.
 if(record(raw.series))for(const frequency of ['annual','quarterly'] as const){
  const group=raw.series[frequency];if(!record(group))continue;
  for(const [key,label,unit] of [['currentRatio','Current ratio','x'],['netMargin','Net margin (fraction)','ratio']] as const){
   if(group[key]===undefined)continue;
   const series=listRows(group[key],200,4,r=>{
    if(!record(r)||!pastDate(r.period,now)||finite(r.v)===null)return null;
    return row(frequency+key+r.period,frequency+' '+label,r.period,[field(label,finite(r.v),unit)]);
   },latestFirst);
   if(!series){partial=true;continue}
   partial||=series.partial;rows.push(...series.rows);
  }
 }
 if(!hasData(fields)&&rows.length===1)return parsed([],{partial,asOf:null});
 return parsed(rows,{partial,asOf:null});
}
function peers(raw:unknown,symbol:string):Parsed|null {
 if(!Array.isArray(raw)||raw.length>1000)return null;
 const cleaned=raw.filter(s=>s!==symbol);
 const p=listRows(cleaned,1000,15,r=>validFinnhubSymbol(r)?row(r,r,null,[]):null);
 return p?parsed(p.rows,{partial:p.partial,asOf:null}):null;
}
function surprises(raw:unknown,symbol:string,now:Date):Parsed|null {
 const data=listRows(raw,80,4,r=>{
  if(!record(r)||r.symbol!==symbol||!pastDate(r.period,now)||!integer(r.quarter,1,4)||!integer(r.year,1900,now.getUTCFullYear()))return null;
  const actual=finite(r.actual),estimate=finite(r.estimate);
  if(actual===null&&estimate===null)return null;
  return row(r.period,'Fiscal '+r.year+' Q'+r.quarter,r.period,[field('Actual EPS',actual,'per share'),field('Estimated EPS',estimate,'per share'),field('Surprise',actual!==null&&estimate!==null?finite(r.surprise):null,'per share'),field('Surprise',actual!==null&&estimate!==null&&estimate!==0?finite(r.surprisePercent):null,'%')]);
 },latestFirst);
 return data?parsed(data.rows,{partial:data.partial}):null;
}
function quote(raw:unknown,symbol:string,now:Date):Parsed|null {
 if(!record(raw)||(raw.symbol!==undefined&&raw.symbol!==symbol))return null;
 const asOf=timestamp(raw.t,now),price=positive(raw.c);if(!asOf||price===null)return null;
 const o=positive(raw.o),h=positive(raw.h),l=positive(raw.l),pc=positive(raw.pc);
 if(h!==null&&l!==null&&(h<l||price>h||price<l||o!==null&&(o>h||o<l)))return null;
 return parsed([row('quote',symbol+' quote',asOf,[field('Price',price,'USD'),field('Day open',o,'USD'),field('Day high',h,'USD'),field('Day low',l,'USD'),field('Previous close',pc,'USD'),field('Change',pc!==null?finite(raw.d):null,'USD'),field('Change',pc!==null?finite(raw.dp):null,'%')])],{asOf,stale:now.getTime()-Date.parse(asOf)>900000});
}
function news(raw:unknown,symbol:string,now:Date,company:boolean):Parsed|null {
 const data=listRows(raw,1000,12,r=>{
  if(!record(r)||!integer(r.id,1,Number.MAX_SAFE_INTEGER))return null;
  const headline=str(r.headline,380),publisher=str(r.source,100),url=articleUrl(r.url),published=timestamp(r.datetime,now);
  if(!headline||!publisher||!url||!published||published.slice(0,10)<finnhubDay(now,-7))return null;
  if(company&&(!str(r.related,500)||!(r.related as string).split(',').map(s=>s.trim()).includes(symbol)))return null;
  return row(String(r.id),headline,published,[field('Publisher',publisher)],url);
 },latestFirst);
 return data?parsed(data.rows,{partial:data.partial}):null;
}
function insider(raw:unknown,symbol:string,now:Date):Parsed|null {
 if(!record(raw)||raw.symbol!==symbol)return null;
 const data=listRows(raw.data,100,20,r=>{
  if(!record(r)||(r.symbol!==undefined&&r.symbol!==symbol)||!dateIn(r.filingDate,now,-90,0)||!pastDate(r.transactionDate,now)||r.transactionDate>r.filingDate)return null;
  const name=str(r.name),code=str(r.transactionCode,4),change=finite(r.change);
  if(!name||!code||!/^[A-Z0-9]+$/.test(code)||change===null)return null;
  const remaining=nonnegative(r.share),price=nonnegative(r.transactionPrice);
  const id=JSON.stringify([name,r.filingDate,r.transactionDate,code,change,remaining,price]);
  return row(id,name,r.filingDate,[field('Transaction date',r.transactionDate),field('Transaction code',code),field('Shares changed',change,'shares'),field('Shares held after',remaining,'shares'),field('Reported transaction price',price,'provider currency')]);
 },latestFirst);
 return data?parsed(data.rows,{partial:data.partial}):null;
}
function sentiment(raw:unknown,symbol:string,now:Date):Parsed|null {
 if(!record(raw)||raw.symbol!==symbol)return null;
 const data=listRows(raw.data,36,6,r=>{
  if(!record(r)||(r.symbol!==undefined&&r.symbol!==symbol)||!integer(r.year,1900,now.getUTCFullYear())||!integer(r.month,1,12))return null;
  const month=r.year+'-'+String(r.month).padStart(2,'0');
  if(month>utcDay(now).slice(0,7)||month<finnhubDay(now,-180).slice(0,7))return null;
  const mspr=finite(r.mspr),change=finite(r.change);
  if(mspr===null||Math.abs(mspr)>100||change===null)return null;
  return row(month,month,null,[field('Period (month)',month),field('MSPR',mspr),field('Net share change',change,'shares')]);
 },(a,b)=>b.id.localeCompare(a.id));
 return data?parsed(data.rows,{partial:data.partial,asOf:data.rows[0]?.id??null}):null;
}
function earningsCalendar(raw:unknown,symbol:string,now:Date):Parsed|null {
 if(!record(raw)||!Array.isArray(raw.earningsCalendar)||raw.earningsCalendar.length>10_000)return null;
 // Some provider calendar responses include the entire market despite an issuer query.
 const relevant=raw.earningsCalendar.filter(r=>!record(r)||!validFinnhubSymbol(r.symbol)||r.symbol===symbol);
 const data=listRows(relevant,200,12,r=>{
  if(!record(r)||r.symbol!==symbol||!dateIn(r.date,now,-14,14)||!integer(r.quarter,1,4)||!integer(r.year,1900,now.getUTCFullYear()+1))return null;
  const reported=r.date<utcDay(now); // no exact release timestamp; suppress same-day and future actuals.
  const hour=r.hour==='bmo'?'Before market open':r.hour==='amc'?'After market close':r.hour==='dmh'?'During market hours':null;
  return row(r.date+'-'+r.year+'-'+r.quarter,'Fiscal '+r.year+' Q'+r.quarter,r.date,[field('Timing',hour),field('Estimated EPS',finite(r.epsEstimate),'per share'),field('Actual EPS',reported?finite(r.epsActual):null,'per share'),field('Estimated revenue',finite(r.revenueEstimate),'provider currency'),field('Actual revenue',reported?finite(r.revenueActual):null,'provider currency')]);
 },(a,b)=>(a.date??'').localeCompare(b.date??''));
 return data?parsed(data.rows,{partial:data.partial,asOf:null}):null;
}
function ipoCalendar(raw:unknown,now:Date):Parsed|null {
 if(!record(raw)||!Array.isArray(raw.ipoCalendar)||raw.ipoCalendar.length>500)return null;
 const data=listRows(raw.ipoCalendar.filter(v=>!record(v)||typeof v.exchange!=='string'||/^(?:NASDAQ|NYSE)(?:\b|\/)/i.test(v.exchange)),500,80,r=>{
  if(!record(r)||!dateIn(r.date,now,-14,14)||!validFinnhubSymbol(r.symbol)||!['expected','priced','withdrawn','filed'].includes(String(r.status)))return null;
  const name=str(r.name),exchange=str(r.exchange),price=str(r.price,50);
  if(!name||!exchange)return null;
  const cleanPrice=price&&/^\d+(?:\.\d+)?(?:\s*-\s*\d+(?:\.\d+)?)?$/.test(price)?price:null;
  return row(r.symbol+'-'+r.date,r.symbol+' · '+name,r.date,[field('Exchange',exchange),field('Status',String(r.status)),field('Shares offered',nonnegative(r.numberOfShares),'shares'),field('Indicative offer price/range',cleanPrice,'provider currency')]);
 },(a,b)=>(a.date??'').localeCompare(b.date??''));
 return data?parsed(data.rows,{partial:data.partial,asOf:null}):null;
}
export function normalizeFinnhub(category:FinnhubCategory,raw:unknown,symbol:string,now=new Date()):Parsed|null {
 if(!validFinnhubSymbol(symbol)||!Number.isFinite(now.getTime())||record(raw)&&Object.hasOwn(raw,'error'))return null;
 switch(category){
  case 'profile':return profile(raw,symbol,now);
  case 'metrics':return metrics(raw,symbol,now);
  case 'peers':return peers(raw,symbol);
  case 'eps-surprises':return surprises(raw,symbol,now);
  case 'quote':return quote(raw,symbol,now);
  case 'company-news':return news(raw,symbol,now,true);
  case 'market-news':return news(raw,symbol,now,false);
  case 'insider-transactions':return insider(raw,symbol,now);
  case 'insider-sentiment':return sentiment(raw,symbol,now);
  case 'earnings-calendar':return earningsCalendar(raw,symbol,now);
  case 'ipo-calendar':return ipoCalendar(raw,now);
 }
}
