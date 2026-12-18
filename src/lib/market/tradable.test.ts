import {expect,it} from "vitest";
import {untradable,worthMover} from "./tradable";
it("spots warrants, rights, preferred shares and notes but not ordinary companies",()=>{
 for(const n of ["Blue Gold Limited - Warrant","DT Cloud Star Acquisition Corporation - Right","Acme Corp Rights","Foo 6.5% Series A Preferred Stock","Bar 7% Notes due 2030"])expect(untradable(n)).toBe(true);
 for(const n of ["Apple Inc.","Brightstar Rights Holdings Inc","Warrant Buffett Fan Co Common Stock".replace("Warrant","Warren")])expect(untradable(n)).toBe(false);
});
it("needs a real, big, liquid, ordinary company",()=>{
 const base={symbol:"A",name:"A Inc",exchange:"N",marketCap:5e9,session:{date:"d",close:10,change:1,volume:1e6,relativeVolume:null}} as never as Parameters<typeof worthMover>[0];
 expect(worthMover(base)).toBe(true);
 expect(worthMover({...base,marketCap:undefined})).toBe(false);
 expect(worthMover({...base,marketCap:1e8})).toBe(false);
 expect(worthMover({...base,session:{...base.session!,volume:100}})).toBe(false);
});
