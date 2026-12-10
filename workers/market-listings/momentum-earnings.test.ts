import {expect,it} from "vitest";
import {staleSymbols,refreshEarnings} from "./momentum-earnings";
const now=new Date("2026-12-10T12:00:00Z");
it("rechecks missing, week-old and passed estimates only",()=>{
 const cache={version:1 as const,updatedAt:"",bySymbol:{
  OK:{last:"2026-10-30",next:"2027-01-29",basis:"8-K item 2.02" as const,checkedAt:"2026-12-08T00:00:00Z"},
  OLD:{last:"2026-10-30",next:"2027-01-29",basis:"8-K item 2.02" as const,checkedAt:"2026-12-01T00:00:00Z"},
  PAST:{last:"2026-09-01",next:"2026-12-01",basis:"8-K item 2.02" as const,checkedAt:"2026-12-08T00:00:00Z"},
  PASTTODAY:{last:"2026-09-01",next:"2026-12-01",basis:"8-K item 2.02" as const,checkedAt:"2026-12-10T06:00:00Z"}}};
 expect(staleSymbols(["OK","OLD","PAST","PASTTODAY","NEW"],cache,now)).toEqual(["OLD","PAST","NEW"]);
});
it("does nothing without an SEC contact",async()=>{
 expect(await refreshEarnings({} as never,{} as never,["AAA"],now)).toBeNull();
});
