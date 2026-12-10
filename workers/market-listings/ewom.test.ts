import {expect,it} from "vitest";
import {ewomFor,ewomList,type EwomFile} from "./ewom";
const file:EwomFile={version:1,asof:"2026-11-30",month:"2026-11",generatedAt:"",stocks:3,tier:"Supported by our data",test:{},signalLabels:{},forward:{score:{},focused:{},spread:{},months:[]},
 rows:{AAA:{score:40,focused:null,industry:"Banking",signals:{}},BBB:{score:90,focused:null,industry:"Retail",signals:{}},CCC:{score:null,focused:null,industry:"Retail",signals:{}}}};
it("lists ranked stocks best first with names and last close, skipping unranked",()=>{
 const out=ewomList(file,{session:"2026-12-09",rows:[{symbol:"BBB",name:"Bee Corp",session:{close:12,change:1.5}}]});
 expect(out.rows.map(r=>r.symbol)).toEqual(["BBB","AAA"]);
 expect(out.rows[0]).toMatchObject({name:"Bee Corp",price:12,change:1.5});
 expect(out.rows[1]).toMatchObject({name:"AAA",price:null});
 expect(out.session).toBe("2026-12-09");
});
it("returns one stock's row without the others",()=>{
 const one=ewomFor(file,"AAA") as Record<string,unknown>;
 expect(one.row).toMatchObject({score:40});expect(one.rows).toBeUndefined();
});
