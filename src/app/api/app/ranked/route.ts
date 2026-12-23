import {readStrongRising} from "@/lib/market/listing-snapshot.server";
import {appJson,appRefusal,appRefuse} from "@/lib/app-request.server";

export const dynamic="force-dynamic";
/** The website's "Strong and rising" list in its saved order, without the fields the app does not show. */
export async function GET(request:Request){
 try{
  const refusal=await appRefusal(request);
  if(refusal)return refusal;
  const file=await readStrongRising();
  if(!file)return appRefuse(503,"The ranked list is temporarily unavailable.");
  return appJson({session:file.session,rows:file.rows.slice(0,100).map(({symbol,name,sector,price,change1d,r6})=>({symbol,name,sector,price,change1d,r6}))});
 }catch{return appRefuse(503,"The ranked list is temporarily unavailable.");}
}
