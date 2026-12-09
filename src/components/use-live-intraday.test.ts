import {expect,it} from "vitest";
import {liveDayBars} from "./use-live-intraday";
const b=(t:string,c=1)=>({timestamp:t,open:c,high:c,low:c,close:c,volume:1});
it("keeps only the running trading day's bars, in time order",()=>{
 const rows=liveDayBars([b("2026-12-09T15:00:00Z"),b("2026-12-08T20:59:00Z"),b("2026-12-09T09:00:00Z"),{timestamp:"bad"}],"2026-12-09");
 expect(rows.map(r=>r.timestamp)).toEqual(["2026-12-09T09:00:00Z","2026-12-09T15:00:00Z"]);
 expect(liveDayBars(null,"2026-12-09")).toEqual([]);
});
