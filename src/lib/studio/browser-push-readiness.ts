/** Read-only local preflight. Never requests permission, installs a worker or creates a subscription. */
export type PushBrowserStatus="unsupported"|"worker"|"ready"|"denied";
export type PushPermission=NotificationPermission|"unknown";
type Inspection={browser:PushBrowserStatus;permission:PushPermission;registration:ServiceWorkerRegistration|null;subscription:PushSubscription|null};
type Context={secure:boolean;origin:string;pushSupported:boolean;permission:PushPermission;getRegistration?:()=>Promise<ServiceWorkerRegistration|undefined>};
function bounded<T>(operation:Promise<T>,signal?:AbortSignal):Promise<T>{
 if(!signal)return operation;
 return new Promise((resolve,reject)=>{
  const abort=()=>reject(new Error("Inspection aborted"));
  signal.addEventListener("abort",abort,{once:true});
  if(signal.aborted)abort();
  operation.then(resolve,reject).finally(()=>signal.removeEventListener("abort",abort));
 });
}
export async function inspectPushBrowser(context:Context,signal?:AbortSignal):Promise<Inspection>{
 const {secure,origin,pushSupported,permission,getRegistration}=context;
 const unavailable=(browser:PushBrowserStatus):Inspection=>({browser,permission,registration:null,subscription:null});
 if(!secure||!pushSupported||permission==="unknown"||!getRegistration)return unavailable("unsupported");
 try{
  if(signal?.aborted)return unavailable("worker");
  const registration=await bounded(getRegistration(),signal);
  if(!registration?.active||registration.active.state!=="activated"||registration.active.scriptURL!==`${origin}/sw.js`||registration.scope!==`${origin}/`||!registration.pushManager)return unavailable("worker");
  const subscription=await bounded(registration.pushManager.getSubscription(),signal);
  return {browser:permission==="denied"?"denied":"ready",permission,registration,subscription};
 }catch{return unavailable("worker");}
}
