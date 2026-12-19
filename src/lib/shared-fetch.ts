/** Two parts of one page asking for the same thing at the same moment share one request. */
const waiting=new Map<string,Promise<Response>>();
export function sharedFetch(url:string,{signal,...init}:RequestInit={}):Promise<Response>{
 if(signal?.aborted)return Promise.reject(signal.reason);
 const key=url+"|"+String(init.body??"");
 let request=waiting.get(key);
 if(!request){
  // Its own time limit: one asker leaving must not cancel the answer for the others.
  request=fetch(url,{...init,signal:AbortSignal.timeout(30_000)});
  waiting.set(key,request);
  const done=()=>{waiting.delete(key);};
  request.then(done,done);
 }
 const shared=request;
 return new Promise((resolve,reject)=>{
  signal?.addEventListener("abort",()=>reject(signal.reason),{once:true});
  shared.then(response=>resolve(response.clone()),reject);
 });
}
