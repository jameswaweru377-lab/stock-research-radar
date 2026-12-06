/** Frozen C/F warning definitions from the SIP risk study. No direction or order logic. */
export type RiskBar={t:string;o:number;h:number;l:number;c:number;v:number;vw?:number; synthetic?:boolean};
export type RiskFlags={C:boolean|null;F:boolean|null};
export const unavailableFlags=():RiskFlags=>({C:null,F:null});
export const SHARP_DROP_PCT=3;
export const SHARP_DROP_MINUTES=30;
export const OPENING_MINUTES=15;
export const riskEvidence={
 C:{label:"Opening volatility",effect:"Typical worst dip in the next 15 minutes: 0.62% vs 0.27% normally; no measured direction. 2022–2023 practice years; final check on 2024–2025 pending."},
 F:{label:"Recent sharp decline",effect:"Typical worst dip in the next 15 minutes: 1.03% vs 0.25% normally; no statistically significant average bounce or fall. 2022–2023 practice years; final check on 2024–2025 pending."}
} as const;
export function validRiskBar(b:RiskBar){return Number.isFinite(Date.parse(b.t))&&Date.parse(b.t)%60000===0&&[b.o,b.h,b.l,b.c].every(x=>Number.isFinite(x)&&x>0)&&Number.isFinite(b.v)&&b.v>=0&&b.h>=Math.max(b.o,b.c)&&b.l<=Math.min(b.o,b.c);}
export function openingVolatility(open:number,now:number):boolean|null {
 if(!Number.isFinite(open)||!Number.isFinite(now)||now<open+60000)return null;
 return Math.floor((now-open)/60000)<=OPENING_MINUTES;
}
export function riskObservation(input:RiskBar[],open:number,now:number,live:boolean){
 const expected=Math.max(0,Math.floor((now-open)/60000));
 const end=open+(expected-1)*60000;
 const actual=input.filter(b=>Date.parse(b.t)>=open&&Date.parse(b.t)<=end);
 const map=new Map(actual.filter(b=>validRiskBar(b)&&!b.synthetic).map(b=>[Date.parse(b.t),b]));
 const observed=map.size,coveragePct=expected?100*observed/expected:null;
 const C=openingVolatility(open,now);
 const empty={flags:{C,F:null as boolean|null},researchB:null as boolean|null,asOf:Number.isFinite(open)&&now>=open?new Date(open+expected*60000).toISOString():null,vwapDistance:null as number|null,openingVolume:null as number|null,openingHigh:null as number|null,openingLow:null as number|null,openPrice:null as number|null,coveragePct,expectedMinutes:expected,observedMinutes:observed,syntheticMinutes:0};
 if(!live||!expected||actual.length!==observed||!observed)return empty;
 const rows:RiskBar[]=[];
 for(let t=open;t<=end;t+=60000){const real=map.get(t),prev=rows.at(-1);if(real)rows.push(real);else if(prev)rows.push({t:new Date(t).toISOString(),o:prev.c,h:prev.c,l:prev.c,c:prev.c,v:0,synthetic:true});}
 const syntheticMinutes=rows.filter(b=>b.synthetic).length;
 const blocked=(expected-observed)*5>expected||[end,end-60000,end-120000].every(t=>!map.has(t));
 let vol=0,dollars=0,atr:number|null=null,sum=0;
 for(let i=0;i<rows.length;i++){const b=rows[i];vol+=b.v;dollars+=(b.vw??(b.h+b.l+b.c)/3)*b.v;if(i){const p=rows[i-1].c,tr=Math.max(b.h-b.l,Math.abs(b.h-p),Math.abs(b.l-p));if(i<=14){sum+=tr;if(i===14)atr=sum/14}else atr=(atr!*13+tr)/14}}
 const b=rows.at(-1)!,vwap=vol?dollars/vol:null,prior=rows.at(-SHARP_DROP_MINUTES-1),first=Array.from({length:5},(_,i)=>map.get(open+i*60000)),complete=first.every(x=>x!==undefined);
 return {...empty,syntheticMinutes,researchB:!blocked&&vwap!==null&&atr!==null?b.c>vwap+2*atr:null,flags:{C,F:!blocked&&prior?b.c/prior.c-1<-SHARP_DROP_PCT/100:null},vwapDistance:!blocked&&vwap!==null?100*(b.c/vwap-1):null,openingVolume:complete?first.reduce((s,x)=>s+x!.v,0):null,openingHigh:complete?Math.max(...first.map(x=>x!.h)):null,openingLow:complete?Math.min(...first.map(x=>x!.l)):null,openPrice:map.get(open)?.o??null};
}
export function openingVolume(rows:RiskBar[],open:number){const first=rows.filter(b=>Date.parse(b.t)>=open&&Date.parse(b.t)<open+300000).sort((a,b)=>Date.parse(a.t)-Date.parse(b.t));return first.length===5&&first.every((b,i)=>validRiskBar(b)&&Date.parse(b.t)===open+i*60000)?first.reduce((s,b)=>s+b.v,0):null;}
