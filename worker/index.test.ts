import {describe,it,expect} from "vitest";
import gateway from "./index";
const origin="https://radar.example";
describe("lightweight hybrid gateway",()=>{
 it("serves local health without reaching an origin",async()=>{
  const response=gateway.fetch(new Request(origin+"/healthz"));
  expect(response.status).toBe(200);
  expect(await response.json()).toMatchObject({status:"ok",role:"lightweight-gateway"});
 });
 it("preserves a safe page path but drops potentially sensitive query data",()=>{
  const response=gateway.fetch(new Request(origin+"/stocks/AAPL?token=secret",{headers:{Cookie:"owner=secret"}}));
  expect(response.status).toBe(307);
  expect(response.headers.get("Location")).toBe("https://stock-research-radar.vercel.app/stocks/AAPL");
  expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
  expect(response.headers.has("Set-Cookie")).toBe(false);
 });
 it("does not redirect OAuth callbacks, API requests, or writes",()=>{
  expect(gateway.fetch(new Request(origin+"/api/auth/callback?code=secret")).status).toBe(409);
  expect(gateway.fetch(new Request(origin+"/api/account",{method:"POST",body:"secret"})).status).toBe(405);
  expect(gateway.fetch(new Request(origin+"/api/account/research/luna",{method:"POST"})).status).toBe(405);
 });
 it("rejects open-redirect and encoded paths",()=>{
  for(const path of ["//evil.example","/%2f%2fevil.example"])expect(gateway.fetch(new Request(origin+path)).status).toBe(400);
 });
});
