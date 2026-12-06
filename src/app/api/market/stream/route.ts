// Retired direct upstream route. All charts must use the shared Durable Object.
export const dynamic="force-dynamic";
export function GET(){return Response.json({status:"unavailable",reason:"Use /api/market/stream-ticket and the shared market stream."},{status:410,headers:{"Cache-Control":"no-store"}});}
