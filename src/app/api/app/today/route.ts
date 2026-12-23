import {readStrongSnapshot} from "@/lib/market/listing-snapshot.server";
import {appJson,appRefusal,appRefuse} from "@/lib/app-request.server";

export const dynamic="force-dynamic";
/** The strong companies that rose and fell most in the last completed session, as saved for the website's Today page. */
export async function GET(request:Request){
 try{
  const refusal=await appRefusal(request);
  if(refusal)return refusal;
  const {session,day}=await readStrongSnapshot();
  return session?appJson({session,up:day.up,down:day.down}):appRefuse(503,"Strong companies are temporarily unavailable.");
 }catch{return appRefuse(503,"Strong companies are temporarily unavailable.");}
}
