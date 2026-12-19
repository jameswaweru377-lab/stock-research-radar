// Read-only copy-out of the records that cannot be rebuilt, for the owner's weekly backup.
// Off (404) until RADAR_BACKUP_TOKEN is set. Anything else in the bucket is never served.
const PREFIXES=["forward-test/","ewom/","research/score-archive/","research/snapshot-inputs/"];
const no=()=>new Response("Not found",{status:404,headers:{"Cache-Control":"no-store"}});
function same(a,b){
 if(a.length!==b.length)return false;
 let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
 return diff===0;
}
/** Returns null for any other path, so the site handles it as before. */
export async function handleBackup(request,env){
 const url=new URL(request.url);
 if(url.pathname!=="/backupz")return null;
 const token=env.RADAR_BACKUP_TOKEN??"",bucket=env.RESEARCH_ARCHIVE;
 if(request.method!=="GET"||!bucket||!/^[a-f0-9]{64}$/.test(token)||!same(request.headers.get("authorization")??"","Bearer "+token))return no();
 const key=url.searchParams.get("key");
 if(key!==null){
  if(!PREFIXES.some(p=>key.startsWith(p)))return no();
  const object=await bucket.get(key);
  return object?new Response(object.body,{headers:{"Cache-Control":"no-store","Content-Type":"application/octet-stream"}}):no();
 }
 // One page of one prefix per request: ?part=0..3, then ?cursor= while one is returned.
 const part=Number(url.searchParams.get("part")??0);
 if(!PREFIXES[part])return no();
 const page=await bucket.list({prefix:PREFIXES[part],limit:500,cursor:url.searchParams.get("cursor")??undefined});
 return Response.json({parts:PREFIXES.length,objects:page.objects.map(o=>({key:o.key,etag:o.etag})),cursor:page.truncated?page.cursor:null},{headers:{"Cache-Control":"no-store"}});
}
