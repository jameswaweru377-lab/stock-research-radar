import {expect,it} from "vitest";
import {accountMark,currentHoldings,holdingsSync,planHoldingsSave,readAccountDays,saveHoldings,type AccountDay} from "./holdings-account";
import {holdingRemovalKey} from "./personal-holdings-removals";

const row=(label:string,shares="1",valueCents:number|null=100)=>({account:"Demo",label,shares,valueCents});
const day=(date:string,...rows:ReturnType<typeof row>[])=>({day:date,rows});
const saved=(date:string,rows:ReturnType<typeof row>[],removed:string[]=[]):AccountDay=>({day:date,rows,removed,updatedAt:date+"T10:00:00Z"});
const first=day("2026-12-19",row("AAA")),second=day("2026-12-20",row("AAA","2"),row("BBB"));
const account=[saved("2026-12-19",first.rows),saved("2026-12-20",second.rows)];
const browser={history:[first,second],removed:[] as string[]};

it("knows which copy may be saved without asking",()=>{
 const mark=accountMark(account),edited={...browser,history:[first,day("2026-12-20",row("AAA","3"))]};
 expect(holdingsSync({history:[],removed:[]},[],null)).toBe("empty");
 expect(holdingsSync(browser,[],null)).toBe("unsaved");
 expect(holdingsSync(browser,account,null)).toBe("same");
 expect(holdingsSync({history:[],removed:[]},account,mark)).toBe("restore");
 expect(holdingsSync(edited,account,mark)).toBe("ahead");
 // Changed somewhere else since, or never matched here: the owner chooses.
 expect(holdingsSync(edited,account,accountMark([account[0]]))).toBe("conflict");
 expect(holdingsSync(edited,account,null)).toBe("conflict");
 // Saving must never quietly delete a day that only the account has.
 expect(holdingsSync({...browser,history:[second]},account,mark)).toBe("conflict");
});
it("sends only changed days, each naming the version it replaces",()=>{
 const removed=[holdingRemovalKey(row("BBB"))];
 expect(planHoldingsSave({...browser,removed},account)).toEqual({save:[{...second,removed,expected:"2026-12-20T10:00:00Z"}],drop:[]});
 expect(planHoldingsSave({history:[second],removed:[]},[account[0]])).toEqual({save:[{...second,removed:[],expected:null}],drop:[account[0]]});
});
it("keeps an older day's removals when a newer day is added",()=>{
 const removed=[holdingRemovalKey(row("BBB"))],old=saved("2026-12-20",second.rows,removed);
 expect(planHoldingsSave({history:[second,day("2026-12-21",row("AAA"))],removed:[]},[old]).save.map(item=>item.day)).toEqual(["2026-12-21"]);
});
it("refuses unusable account data",()=>{
 expect(readAccountDays(account)).toEqual(account);
 const good=account[1];
 for(const bad of [null,{},[{...good,updatedAt:"x"}],[{...good,rows:[]}],[{...good,removed:["other"]}],[{...good,removed:null}],[account[1],account[0]],[{...good,rows:[row("AAA","-1")]}]])expect(()=>readAccountDays(bad)).toThrow("could not be read");
 // Unknown fields are not passed on.
 expect(readAccountDays([{...good,rows:[{...row("AAA"),note:"x"}]}])[0].rows).toEqual([row("AAA")]);
});
it("leaves out removed holdings and admits missing values",()=>{
 expect(currentHoldings(second,[holdingRemovalKey(row("BBB"))])).toMatchObject({day:"2026-12-20",rows:[row("AAA","2")],total:100});
 expect(currentHoldings(day("2026-12-20",row("AAA","1",null)),[])).toMatchObject({total:null,missing:1});
 expect(currentHoldings(undefined,[])).toMatchObject({day:null,rows:[]});
});

const fakeServer=(start:AccountDay[],failOn=0)=>{
 let days=start,sent=0;
 return {days:()=>days,read:async()=>days,send:async(raw:object)=>{
  const body=raw as {action:string;day:string;rows:AccountDay["rows"];removed:string[];expected:string|null};
  if(++sent===failOn)throw new Error("offline");
  if((days.find(item=>item.day===body.day)?.updatedAt??null)!==body.expected)throw new Error("stale");
  const next=body.action==="save"?[{day:body.day,rows:body.rows,removed:body.removed,updatedAt:"2026-12-23T10:00:0"+sent+"Z"}]:[];
  days=[...days.filter(item=>item.day!==body.day),...next].sort((a,b)=>a.day.localeCompare(b.day));
  return next;
 }};
};
it("saves everything and continues after an interruption",async()=>{
 const server=fakeServer([],2);let known:AccountDay[]=[];
 const hear=(days:AccountDay[])=>{known=days;};
 await expect(saveHoldings(browser,[],server,hear)).rejects.toThrow("offline");
 expect(known.map(item=>item.day)).toEqual(["2026-12-19"]);
 expect(holdingsSync(browser,known,accountMark(known))).toBe("ahead");
 await saveHoldings(browser,known,server,hear);
 expect(holdingsSync(browser,server.days(),null)).toBe("same");
});
it("removes days this browser does not have only when asked to make them match",async()=>{
 const server=fakeServer(account);
 await saveHoldings({history:[second],removed:[]},account,server,()=>{});
 expect(server.days().map(item=>item.day)).toEqual(["2026-12-20"]);
});
it("does not claim success when the copy read back differs",async()=>{
 const server=fakeServer([]);
 await expect(saveHoldings(browser,[],{...server,read:async()=>[]},()=>{})).rejects.toThrow("does not match");
});
