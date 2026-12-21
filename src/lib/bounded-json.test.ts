import {describe,expect,it,vi} from "vitest";
import {BoundedJsonSizeError,readBoundedJsonBody} from "./bounded-json";
describe("bounded provider JSON",()=>{
 it("counts UTF-8 bytes across chunk boundaries and accepts the exact byte limit",async()=>{
  const data=new TextEncoder().encode('{"name":"€"}');
  const body=new ReadableStream<Uint8Array>({start(c){c.enqueue(data.slice(0,10));c.enqueue(data.slice(10));c.close();}});
  expect(await readBoundedJsonBody(new Response(body),data.byteLength)).toEqual({name:"€"});
  await expect(readBoundedJsonBody(new Response(data),data.byteLength-1)).rejects.toBeInstanceOf(BoundedJsonSizeError);
 });
 it("rejects declared oversized and chunked oversized responses and cancels the body",async()=>{
  const cancel=vi.fn();const stream=new ReadableStream<Uint8Array>({pull(c){c.enqueue(new Uint8Array(10));},cancel});
  await expect(readBoundedJsonBody(new Response(stream,{headers:{"content-length":"100"}}),20)).rejects.toBeInstanceOf(BoundedJsonSizeError);
  expect(cancel).toHaveBeenCalledOnce();
  const cancelChunked=vi.fn();const chunked=new ReadableStream<Uint8Array>({pull(c){c.enqueue(new Uint8Array(10));},cancel:cancelChunked});
  await expect(readBoundedJsonBody(new Response(chunked),15)).rejects.toBeInstanceOf(BoundedJsonSizeError);
  expect(cancelChunked).toHaveBeenCalledOnce();
 });
 it("rejects absent and malformed bodies, permits legitimate null/array JSON for source-specific validation",async()=>{
  await expect(readBoundedJsonBody(new Response(null),10)).rejects.toBeInstanceOf(BoundedJsonSizeError);
  await expect(readBoundedJsonBody(new Response("{"),10)).rejects.toBeInstanceOf(SyntaxError);
  expect(await readBoundedJsonBody(Response.json(null),10)).toBeNull();
  expect(await readBoundedJsonBody(Response.json([1,2]),10)).toEqual([1,2]);
 });
});
