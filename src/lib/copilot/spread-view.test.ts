import {expect,it} from "vitest";
import {sessionDay,spreadView} from "./trade";
const quote=(source:string,percent:number,status="current")=>({dollars:.5,percent,asOf:"2026-12-11T11:18:54Z",source,status});
it("gives a verdict only for a current all-exchange quote",()=>{
 expect(spreadView(quote("Alpaca consolidated delayed SIP snapshot",.03))).toEqual({coverage:"All exchanges, 15 min delayed",verdict:"Very cheap"});
 expect(spreadView(quote("Alpaca consolidated delayed SIP snapshot",.9)).verdict).toBe("Expensive");
 expect(spreadView(quote("Alpaca IEX snapshot",2.1))).toEqual({coverage:"IEX, one exchange",verdict:null});
 expect(spreadView(quote("Alpaca consolidated delayed SIP snapshot",.03,"stale"))).toEqual({coverage:"All exchanges, 15 min delayed · old quote",verdict:null});
});
it("names a session day",()=>{expect(sessionDay("2026-12-10")).toBe("Thu 10 Dec");});
