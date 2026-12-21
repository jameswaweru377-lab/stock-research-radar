/** Parse a provider JSON body within a decoded-byte budget. Callers retain their
 * existing HTTP status/content-type and domain-specific validation policies.
 */
export class BoundedJsonSizeError extends Error {
 constructor(){super("Provider JSON body missing or too large.");}
}
export async function readBoundedJsonBody(response:Response,maxBytes:number):Promise<unknown>{
 if(!response.body||Number(response.headers.get("content-length"))>maxBytes){
  await response.body?.cancel().catch(()=>{});
  throw new BoundedJsonSizeError();
 }
 const reader=response.body.getReader(),decoder=new TextDecoder();
 let bytes=0,text="";
 try{
  for(;;){
   const item=await reader.read();
   if(item.done)break;
   bytes+=item.value.byteLength;
   if(bytes>maxBytes)throw new BoundedJsonSizeError();
   text+=decoder.decode(item.value,{stream:true});
  }
  return JSON.parse(text+decoder.decode()) as unknown;
 }catch(error){
  await reader.cancel().catch(()=>{});
  throw error;
 }finally{reader.releaseLock();}
}
