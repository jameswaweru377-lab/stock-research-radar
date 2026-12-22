/** Version 2. Fixed entry capital. Adverse spread and costs are already included in both prices. */
export const RETURN_POLICY = "entry-notional-v2";
export function modelTrade(side:"long"|"short",open:number,close:number,bps:number,capital=10_000){
 if(![open,close,capital].every(x=>Number.isFinite(x)&&x>0)||!Number.isFinite(bps)||bps<0||bps>100)return null;
 const sign=side==="long"?1:-1,friction=bps/10_000;
 const entry=open*(1+sign*friction),exit=close*(1-sign*friction);
 const quantity=capital/entry,delta=sign*(exit-entry);
 const pnl=quantity*delta,netReturnPct=100*(delta/entry);
 if(![entry,exit,quantity,pnl,netReturnPct].every(Number.isFinite)||entry<=0||exit<=0||quantity<=0)return null;
 return {entry,exit,quantity,pnl,netReturnPct:netReturnPct||0};
}
