/** Free-tier front door: no SSR, credentials, portfolio data, or paid inference.
 * Browser sessions start on Vercel; this Worker never forwards cookies or bodies. */
const appOrigin = "https://stock-research-radar.vercel.app";
const headers = {"Cache-Control":"no-store","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"};
export default {
 fetch(request:Request):Response {
  const url=new URL(request.url);
  const method=request.method;
  const json=(data:object,status=200)=>new Response(method==="HEAD"?null:JSON.stringify(data),{status,headers:{...headers,"Content-Type":"application/json; charset=utf-8"}});
  if(method!=="GET"&&method!=="HEAD")return json({error:"Use the Vercel application directly."},405);
  if(url.pathname==="/healthz"&&!url.search)return json({status:"ok",role:"lightweight-gateway",application:appOrigin});
  // An old client must not redirect API requests, OAuth codes or write methods.
  if(url.pathname.startsWith("/api/")||url.pathname==="/api")return json({error:"API requests must use the Vercel application directly."},409);
  // Fixed origin, bounded simple paths, no query parameters or credentials.
  if(!/^\/[A-Za-z0-9/_.-]{0,511}$/.test(url.pathname)||url.pathname.includes("//"))return json({error:"Invalid path."},400);
  const destination=new URL(appOrigin);
  destination.pathname=url.pathname;
  return new Response(null,{status:307,headers:{...headers,Location:destination.href}});
 }
};
