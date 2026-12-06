import {describe,it,expect} from "vitest";
import {riskObservation,openingVolume,type RiskBar} from "./confirmed-risk";
const open=Date.parse("2026-12-07T14:30:00Z");
const rows=(n:number):RiskBar[]=>Array.from({length:n},(_,i)=>{const c=100+i*.1;return {t:new Date(open+i*60000).toISOString(),o:c,h:c+.1,l:c-.1,c,v:100,vw:c}});
function frozen(bars:RiskBar[]){let volume=0,dollars=0,atr:number|null=null,sum=0;for(let i=0;i<bars.length;i++){const b=bars[i];volume+=b.v;dollars+=(b.vw??(b.h+b.l+b.c)/3)*b.v;if(i){const prev=bars[i-1].c,tr=Math.max(b.h-b.l,Math.abs(b.h-prev),Math.abs(b.l-prev));if(i<=14){sum+=tr;if(i===14)atr=sum/14}else atr=(atr!*13+tr)/14}}const b=bars.at(-1)!,vwap=volume?dollars/volume:null,prior30=bars.at(-31)?.c;return {B:vwap!==null&&atr!==null?b.c>vwap+2*atr:null,C:bars.length>=1&&bars.length<=15,F:prior30&&prior30>0?b.c/prior30-1<-.03:null}}
describe("frozen research risk parity",()=>{
 it("matches every closed prefix including ATR warmup, opening boundary and sharp decline",()=>{const data=rows(70);for(let i=35;i<data.length;i++){const x=data[i];x.o-=6;x.h-=6;x.l-=6;x.c-=6;x.vw=x.c}for(let n=1;n<=data.length;n++)expect(riskObservation(data,open,open+n*60000,true).flags).toEqual(frozen(data.slice(0,n)))});
 it("does not read unfinished bar or accept stale, missing, duplicate or delayed bars",()=>{const data=rows(40),now=open+40*60000;expect(riskObservation(data,open,now,false).flags).toEqual({B:null,C:null,F:null});expect(riskObservation(data.slice(0,-1),open,now,true).asOf).toBeNull();expect(riskObservation(data.filter((_,i)=>i!==5),open,now,true).asOf).toBeNull();expect(riskObservation([...data,data[5]],open,now,true).asOf).toBeNull();expect(riskObservation([...data,...rows(41).slice(-1)],open,now,true)).toEqual(riskObservation(data,open,now,true))});
 it("requires five complete opening minutes",()=>{expect(openingVolume(rows(5),open)).toBe(500);expect(openingVolume(rows(4),open)).toBeNull()});
});
