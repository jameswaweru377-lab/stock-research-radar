import {accessCookie,ownerFor,privateEnabled} from "./private-session";
import {exactHoldingTicker,portfolioQuoteMaxSymbols} from "./portfolio-delayed";

const headers={"Cache-Control":"private, no-store, max-age=0","X-Content-Type-Options":"nosniff"};
export const portfolioReply=(body:unknown,status=200)=>Response.json(body,{status,headers});
const invalid=()=>portfolioReply({status:"invalid"},400);
const bodyLimit=1024;

export async function portfolioRequest(request:Request):Promise<string[]|Response>{
 const site=request.headers.get("sec-fetch-site");
 if(!privateEnabled()||request.headers.get("origin")!==new URL(request.url).origin||(site&&site!=="same-origin"))return portfolioReply({status:"denied"},403);
 const tokens=(request.headers.get("cookie")??"").split(";").map(c=>c.trim()).filter(c=>c.startsWith(accessCookie+"="));
 if(tokens.length!==1||!await ownerFor(tokens[0].slice(accessCookie.length+1)))return portfolioReply({status:"denied"},401);
 const type=request.headers.get("content-type")?.split(";")[0].trim();
 if(type!=="application/json"||Number(request.headers.get("content-length"))>bodyLimit||!request.body)return invalid();
 const reader=request.body.getReader(),decoder=new TextDecoder("utf-8",{fatal:true});
 let length=0,text="";
 try{
  for(;;){
   const part=await reader.read();
   if(part.done)break;
   length+=part.value.byteLength;
   if(length>bodyLimit){await reader.cancel();return invalid();}
   text+=decoder.decode(part.value,{stream:true});
  }
  const payload:unknown=JSON.parse(text+decoder.decode());
  if(!payload||typeof payload!=="object"||Array.isArray(payload)||Object.keys(payload).join()!=="symbols")return invalid();
  const {symbols}=payload as {symbols?:unknown};
  if(!Array.isArray(symbols)||!symbols.length||symbols.length>portfolioQuoteMaxSymbols||!symbols.every((s):s is string=>typeof s==="string"&&exactHoldingTicker(s)!==null))return invalid();
  return [...new Set(symbols)].sort();
 }catch{return invalid();}
 finally{reader.releaseLock();}
}
