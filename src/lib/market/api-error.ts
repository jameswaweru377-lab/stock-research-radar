// Do not serialize provider/stack details into a response. Codes remain stable.
export function marketApiFailure(code:string,error:unknown){
 console.error("[market-api]",code,error instanceof Error?error.message.slice(0,500):"Unknown error");
 return {code,reason:"Market data is temporarily unavailable. Try again later."};
}
