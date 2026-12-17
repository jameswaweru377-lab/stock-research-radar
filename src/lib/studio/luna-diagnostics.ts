import {fetchWithoutRedirect} from '../fetch-without-redirect';
export function providerFailure(status:number){
 if(status===401)return 'invalid-key';
 if(status===403)return 'permission-denied';
 if(status===404)return 'model-not-found';
 if(status===429)return 'rate-or-quota-limit';
 if(status===400||status===422)return 'request-rejected';
 return 'provider-error';
}
export async function checkModel(key:string,request:typeof fetch=fetch){
 try{
 const response=await fetchWithoutRedirect('https://api.openai.com/v1/models/gpt-6-luna',{method:'GET',headers:{Authorization:'Bearer '+key},cache:'no-store',signal:AbortSignal.timeout(10000)},request);
 if(!response.ok)return providerFailure(response.status);
 const raw=await response.text();
 return raw.length<=100000&&JSON.parse(raw).id==='gpt-6-luna'?'model-accessible':'unexpected-model-response';
 }catch{return 'network-or-response-error'}
}
