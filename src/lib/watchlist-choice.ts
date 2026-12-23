export type WatchlistCategory="normal"|"volatile";
export type WatchlistChoice=WatchlistCategory|"remove"|null;
export type WatchlistChoiceRequest={symbol:string;current:WatchlistCategory|null};
const listeners=new Set<()=>void>();
let pending:{request:WatchlistChoiceRequest;resolve:(choice:WatchlistChoice)=>void}|null=null;
const emit=()=>listeners.forEach(listener=>listener());
export function subscribeWatchlistChoice(listener:()=>void){listeners.add(listener);return()=>{listeners.delete(listener);};}
export function readWatchlistChoice(){return pending?.request??null;}
export function chooseWatchlistCategory(symbol:string,current:WatchlistCategory|null):Promise<WatchlistChoice>{
 if(pending)return Promise.resolve(null);
 return new Promise(resolve=>{pending={request:{symbol,current},resolve};emit();});
}
export function finishWatchlistChoice(request:WatchlistChoiceRequest,choice:WatchlistChoice){
 if(pending?.request!==request)return;
 if(choice==="remove"&&!request.current)return;
 const resolve=pending.resolve;pending=null;emit();resolve(choice);
}
