import {expect,it,vi} from "vitest";
import {enrichRows} from "./enrich";
import type {SnapshotRow} from "../../src/lib/market/listing-snapshot";
import type {ExtendedRow} from "../../src/lib/market/extended-listings";
const row=(symbol:string,change:number,volume=10000):SnapshotRow=>({symbol,name:symbol,exchange:"NYSE",sector:"Technology",session:{date:"2026-12-04",close:10,change,volume,relativeVolume:2,averageDailyVolume:10000},screen:{} as SnapshotRow["screen"]});
it("enriches purely from saved observations and excludes thin sector rows",()=>{
 const fetch=vi.spyOn(globalThis,"fetch");
 const regular=[row("SPY",1),row("QQQ",2),row("A",3),row("B",99,1)];
 const context=enrichRows(regular,{source:"SIP",asOf:"2026-12-04"});
 expect(context.spy.value).toBe(1);expect(context.qqq.value).toBe(2);expect(context.sectors.Technology.value).toBe(2);
 expect(regular[2].facts?.dollarVolume.value).toBe(100000);
 const extended:ExtendedRow={symbol:"A",name:"A",price:10,high:10,low:10,change:0,gap:0,regularClose:10,volume:3500,dollarVolume:35000,trades:100,firstBar:"2026-12-04T21:00:00Z",lastBar:"2026-12-04T21:15:00Z"};
 const data=enrichRows([extended],{source:"SIP",asOf:"2026-12-04T21:30:00Z",regularRows:regular});
 expect(extended.facts?.normalDayVolume.value).toBe(35);expect(data.qqq.status).toBe("unavailable");expect(data.sectors.Technology).toBeUndefined();
 expect(fetch).not.toHaveBeenCalled();fetch.mockRestore();
});
