/** Exact shared read policy for owner-only chart endpoints.
 * Do not apply this policy to writes or routes with stricter origin requirements.
 */
export function marketReadOriginAllowed(request:Request,url=new URL(request.url)){
 const site=request.headers.get("sec-fetch-site"),origin=request.headers.get("origin");
 return (site===null||site==="same-origin"||site==="none")&&(!origin||origin===url.origin);
}

/** Reject ambiguous duplicate cookies; do not decode or normalize the credential. */
export function uniqueRequestCookie(request:Request,name:string):string|null{
 const prefix=name+"=";
 const matches=request.headers.get("cookie")?.split(";").map(v=>v.trim()).filter(v=>v.startsWith(prefix))??[];
 return matches.length===1?matches[0].slice(prefix.length):null;
}
