import {marketReadOriginAllowed,uniqueRequestCookie} from "./market/request-guards";
import {accessCookie,ownerFor,privateEnabled} from "./private-session";

const headers={"Cache-Control":"private, no-store"};
export const appJson=(body:unknown,status=200)=>Response.json(body,{status,headers});
export const appRefuse=(status:number,error:string)=>appJson({error},status);
/** Owner check shared by the Android app's read-only routes: the refusal to send, or null when the owner is asking. */
export async function appRefusal(request:Request):Promise<Response|null>{
 if(!privateEnabled()||!marketReadOriginAllowed(request))return appRefuse(403,"Not available.");
 const token=uniqueRequestCookie(request,accessCookie);
 return token&&await ownerFor(token)?null:appRefuse(401,"Sign in to continue.");
}
