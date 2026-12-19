import {describe,expect,it,vi} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";

let reading:{quotes:Record<string,unknown>;status:string};
vi.mock("./use-display-quotes",()=>({useDisplayQuoteReading:()=>reading}));
import {UnlistedNote} from "./unlisted-note";

describe("unlisted ticker note",()=>{
 const html=(next:typeof reading)=>{reading=next;return renderToStaticMarkup(<UnlistedNote symbol="ZZZZQ"/>);};
 it("appears only once it is known there is no price",()=>{
  expect(html({quotes:{},status:"ready"})).toContain("no listing or price for ZZZZQ");
  expect(html({quotes:{},status:"loading"})).toBe("");
  expect(html({quotes:{},status:"unavailable"})).toBe("");
  expect(html({quotes:{ZZZZQ:{}},status:"ready"})).toBe("");
 });
});
