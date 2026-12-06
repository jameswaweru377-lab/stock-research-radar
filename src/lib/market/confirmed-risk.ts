/** Frozen B/C/F definitions from the SIP risk study. No direction or order logic. */
export type RiskBar={t:string;o:number;h:number;l:number;c:number;v:number;vw?:number};
export type RiskFlags={B:boolean|null;C:boolean|null;F:boolean|null};
export const unavailableFlags=():RiskFlags=>({B:null,C:null,F:null});
export const riskEvidence={
 B:{label:"Stretched above VWAP",effect:"Historically weaker next hour (about −0.05%). 15/30/60-minute differences: −0.015/−0.028/−0.050%."},
 C:{label:"Opening volatility",effect:"Historically larger adverse excursion: +0.28/+0.34/+0.37 percentage points at 15/30/60 minutes."},
 F:{label:"Recent sharp decline",effect:"Historically larger adverse excursion: +0.66/+0.85/+1.04 points at 15/30/60 minutes, despite a mean bounce of +0.14–0.20%."}
} as const;
export function validRiskBar(b:RiskBar){return Number.isFinite(Date.parse(b.t))&&Date.parse(b.t)%60000===0&&[b.o,b.h,b.l,b.c].every(x=>Number.isFinite(x)&&x>0)&&Number.isFinite(b.v)&&b.v>=0&&b.h>=Math.max(b.o,b.c)&&b.l<=Math.min(b.o,b.c);}
export function riskObservation(input:RiskBar[],open:number,now:number,live:boolean){
 const empty={flags:unavailableFlags(),asOf:null as string|null,vwapDistance:null as number|null,openingVolume:null as number|null,openingHigh:null as number|null,openingLow:null as number|null,openPrice:null as number|null};
 if(!live||!Number.isFinite(open)||now<open+60000)return empty;
 const end=Math.floor(now/60000)*60000-60000;
 const rows=input.filter(b=>Date.parse(b.t)>=open&&Date.parse(b.t)<=end).sort((a,b)=>Date.parse(a.t)-Date.parse(b.t));
 // A missing venue minute is not proof of an absent consolidated trade. Fail closed.
 if(!rows.length||rows.some((b,i)=>!validRiskBar(b)||Date.parse(b.t)!==open+i*60000)||Date.parse(rows.at(-1)!.t)!==end)return empty;
 let vol=0,dollars=0,atr:number|null=null,sum=0;
 for(let i=0;i<rows.length;i++){const b=rows[i];vol+=b.v;dollars+=(b.vw??(b.h+b.l+b.c)/3)*b.v;if(i){const p=rows[i-1].c,tr=Math.max(b.h-b.l,Math.abs(b.h-p),Math.abs(b.l-p));if(i<=14){sum+=tr;if(i===14)atr=sum/14}else atr=(atr!*13+tr)/14}}
 const b=rows.at(-1)!,vwap=vol?dollars/vol:null,prior=rows.at(-31),elapsed=rows.length,first=rows.slice(0,5);
 return {flags:{B:vwap!==null&&atr!==null?b.c>vwap+2*atr:null,C:elapsed>=1&&elapsed<=15,F:prior?b.c/prior.c-1<-.03:null},asOf:new Date(end+60000).toISOString(),vwapDistance:vwap!==null?100*(b.c/vwap-1):null,openingVolume:first.length===5?first.reduce((s,x)=>s+x.v,0):null,openingHigh:first.length===5?Math.max(...first.map(x=>x.h)):null,openingLow:first.length===5?Math.min(...first.map(x=>x.l)):null,openPrice:rows[0].o};
}
export function openingVolume(rows:RiskBar[],open:number){const first=rows.filter(b=>Date.parse(b.t)>=open&&Date.parse(b.t)<open+300000).sort((a,b)=>Date.parse(a.t)-Date.parse(b.t));return first.length===5&&first.every((b,i)=>validRiskBar(b)&&Date.parse(b.t)===open+i*60000)?first.reduce((s,b)=>s+b.v,0):null;}
