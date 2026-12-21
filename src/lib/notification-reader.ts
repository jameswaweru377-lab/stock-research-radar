/** Browser-only coalescing of overlapping reads; never persist private notifications. */
export type ServerRow={id:string;kind?:string;symbol?:string|null;title:string;body:string;url:string;created_at:string;read_at:string|null;telegram_status?:string|null;push_status?:string|null;data:{source:string;asOf:string;gainers?:unknown;losers?:unknown;watchlist?:unknown;signal?:unknown;stage?:unknown;score?:unknown}};
export type ServerNotifications={rows:ServerRow[];unread:number};

export function createNotificationReader(fetcher:typeof fetch=(...args)=>fetch(...args)){
 const pending=new Map<number,Promise<ServerNotifications|null>>();
 const read=(page:number):Promise<ServerNotifications|null>=>{
  const existing=pending.get(page);
  if(existing)return existing;
  const request=(async()=>{
   try{
    const response=await fetcher("/api/account/notifications?page="+page,{cache:"no-store",credentials:"same-origin",signal:AbortSignal.timeout(30_000)});
    if(!response.ok){await response.body?.cancel().catch(()=>{});return null;}
    const data=await response.json();
    return data&&Array.isArray(data.rows)&&Number.isInteger(data.unread)?data as ServerNotifications:null;
   }catch{return null;}
  })();
  pending.set(page,request);
  void request.then(()=>{if(pending.get(page)===request)pending.delete(page);});
  return request;
 };
 // A read-status change must not reuse a request begun before the mutation.
 return {read,invalidate:()=>pending.clear()};
}
