import {readHistory,withTotals,type Holding,type Snapshot} from "./personal-holdings";
import {holdingRemovalKey} from "./personal-holdings-removals";

/** One day as saved in the owner's account. updatedAt names the exact version a later save must replace. */
export type AccountDay=Snapshot&{removed:string[];updatedAt:string};
export type HoldingsCopy={history:readonly Snapshot[];removed:readonly string[]};
export type HoldingsSave=Snapshot&{removed:string[];expected:string|null};

const clean=({account,label,shares,valueCents,appChangeBps}:Holding):Holding=>({account,label,shares,valueCents,...(appChangeBps===undefined?{}:{appChangeBps})});
/** Checks one day with the website's own rules. Throws when any part is not usable. */
export function readHoldingsDay(value:unknown):Snapshot&{removed:string[]}{
 const {day,rows,removed}=(value??{}) as Record<string,unknown>;
 const [snapshot]=readHistory(JSON.stringify([{day,rows}])),keys=new Set(snapshot.rows.map(holdingRemovalKey));
 if(!Array.isArray(removed)||removed.length!==new Set(removed).size||!removed.every(key=>typeof key==="string"&&keys.has(key)))throw new Error("Saved holdings could not be read.");
 return {day:snapshot.day,rows:snapshot.rows.map(clean),removed:[...removed].sort()};
}
export function readAccountDays(value:unknown):AccountDay[]{
 if(!Array.isArray(value))throw new Error("Saved holdings could not be read.");
 const days=value.map(item=>{
  const updatedAt=(item as {updatedAt?:unknown}|null)?.updatedAt;
  if(typeof updatedAt!=="string"||!Number.isFinite(Date.parse(updatedAt)))throw new Error("Saved holdings could not be read.");
  return {...readHoldingsDay(item),updatedAt};
 });
 if(days.length)readHistory(JSON.stringify(days));
 return days;
}

const same=(a:Pick<AccountDay,"rows"|"removed">,b:Pick<AccountDay,"rows"|"removed">)=>JSON.stringify([a.rows.map(rowText),[...a.removed].sort()])===JSON.stringify([b.rows.map(rowText),[...b.removed].sort()]);
const rowText=(row:Holding)=>JSON.stringify([row.account,row.label,row.shares,row.valueCents,row.appChangeBps??null]);

/** What must change in the account for it to match this browser. Removals belong to the latest day only. */
export function planHoldingsSave({history,removed}:HoldingsCopy,account:readonly AccountDay[]){
 const saved=new Map(account.map(item=>[item.day,item])),latest=history.at(-1)?.day;
 const save=history.flatMap(({day,rows}):HoldingsSave[]=>{
  const old=saved.get(day),next={rows:rows.map(clean),removed:day===latest?[...removed]:old?.removed??[]};
  return old&&same(next,old)?[]:[{day,...next,expected:old?.updatedAt??null}];
 });
 const kept=new Set(history.map(item=>item.day));
 return {save,drop:account.filter(item=>!kept.has(item.day))};
}
/** Names every version in the account, so a browser can tell whether another one changed it. */
export const accountMark=(account:readonly AccountDay[])=>JSON.stringify(account.map(item=>[item.day,item.updatedAt]));

export type HoldingsSync="empty"|"unsaved"|"same"|"ahead"|"restore"|"conflict";
/** mark is the account's state when this browser last matched it. Only then may the browser's own changes be saved unasked. */
export function holdingsSync(browser:HoldingsCopy,account:readonly AccountDay[],mark:string|null):HoldingsSync{
 if(!account.length)return browser.history.length?"unsaved":"empty";
 if(!browser.history.length)return "restore";
 const {save,drop}=planHoldingsSave(browser,account);
 return !save.length&&!drop.length?"same":mark===accountMark(account)&&!drop.length?"ahead":"conflict";
}
/** The holdings that count today, with their recorded total. */
export function currentHoldings(latest:Snapshot|undefined,removed:readonly string[]){
 const rows=latest?.rows.filter(row=>!removed.includes(holdingRemovalKey(row)))??[];
 return {day:latest?.day??null,rows,...withTotals(rows)};
}

/** Makes the account match this browser one day at a time, then reads it all back. onDays hears about every step,
 * so an interrupted save can continue where it stopped. Nothing here touches the browser copy. */
export async function saveHoldings(browser:HoldingsCopy,account:readonly AccountDay[],server:{read():Promise<AccountDay[]>;send(body:object):Promise<AccountDay[]>},onDays:(days:AccountDay[])=>void){
 const {save,drop}=planHoldingsSave(browser,account);
 let days=[...account];
 const step=(day:string,saved:AccountDay[])=>{days=[...days.filter(item=>item.day!==day),...saved].sort((a,b)=>a.day.localeCompare(b.day));onDays(days);};
 for(const item of save)step(item.day,await server.send({action:"save",...item}));
 for(const item of drop){await server.send({action:"delete-day",day:item.day,expected:item.updatedAt});step(item.day,[]);}
 const check=await server.read(),left=planHoldingsSave(browser,check);
 if(left.save.length||left.drop.length)throw new Error("The account copy does not match this browser yet. Your browser copy is unchanged.");
 onDays(check);
}
