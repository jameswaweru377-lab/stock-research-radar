import {accessCookie,ownerFor,privateEnabled} from "@/lib/private-session";
import {readRiskObservations} from "@/lib/market/confirmed-risk.server";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
export async function GET(request:Request){
 const url=new URL(request.url),site=request.headers.get("sec-fetch-site"),origin=request.headers.get("origin");
 const fail=(reason:string,status:number)=>Response.json({status:"unavailable",reason,rows:[],asOf:null},{status,headers});
 if(!privateEnabled()||(site!==null&&site!=="same-origin"&&site!=="none")||(origin&&origin!==url.origin))return fail("Unauthorized",403);
 const token=request.headers.get("cookie")?.split(";").map(x=>x.trim()).find(x=>x.startsWith(accessCookie+"="))?.slice(accessCookie.length+1);
 try{if(!await ownerFor(token))return fail("Sign in required",401);const symbols=[...new Set((url.searchParams.get("symbols")??"").split(","))].sort();if(symbols.length>20||symbols.some(s=>! /^[A-Z][A-Z0-9.-]{0,14}$/.test(s)))return fail("Invalid symbols",400);return Response.json(await readRiskObservations(symbols,url.searchParams.get("history")==="1"),{headers})}catch{return fail("Closed-minute feed unavailable",503)}
}
