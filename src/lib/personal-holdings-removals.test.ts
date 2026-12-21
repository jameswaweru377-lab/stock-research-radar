import {expect,it} from "vitest";
import {parseRows,toDraft} from "./personal-holdings";
import {holdingRemovalKey,markHoldingRemoved,removedHoldingKeys} from "./personal-holdings-removals";

const latest={day:"2027-01-04",rows:parseRows("Demo A,FICTION,1,10\nDemo B,FICTION,2,20")};
const key=holdingRemovalKey(latest.rows[0]);

it("excludes only the selected exact account and holding without touching the snapshot",()=>{
 const baseline=JSON.stringify(latest);
 const mark=markHoldingRemoved(latest,latest.day,key,null);
 const removed=removedHoldingKeys(latest,mark);
 expect(removed).toEqual(new Set([key]));
 expect(toDraft(latest.rows.filter(row=>!removed.has(holdingRemovalKey(row))))).not.toContain("Demo A");
 expect(JSON.stringify(latest)).toBe(baseline);
 expect(removedHoldingKeys({...latest,day:"2027-01-05"},mark).size).toBe(0);
});
it("can exclude all rows and rejects stale, unmatched, repeated or unreadable marks",()=>{
 const removed=markHoldingRemoved(latest,latest.day,key,null);
 const all=markHoldingRemoved(latest,latest.day,holdingRemovalKey(latest.rows[1]),removed);
 expect(removedHoldingKeys(latest,all).size).toBe(latest.rows.length);
 expect(()=>markHoldingRemoved(latest,"2027-01-05",key,null)).toThrow(/snapshot/i);
 expect(()=>markHoldingRemoved(latest,latest.day,"not a selection",null)).toThrow(/holding/i);
 expect(()=>markHoldingRemoved(latest,latest.day,key,removed)).toThrow(/holding/i);
 expect(()=>markHoldingRemoved(latest,latest.day,key,"{")).toThrow(/unreadable/i);
});
