import {describe,it,expect} from "vitest";
import {issuerSlotStart,parseIssuerGrant,issuerWorkDue} from "./issuer-slot";
describe("issuer screening budget",()=>{
 it("returns a stable half-hour slot in market hours only",()=>{
  expect(issuerSlotStart(new Date("2026-11-30T14:49:00Z"))).toBe("2026-11-30T14:30:00.000Z");
  expect(issuerSlotStart(new Date("2026-11-30T14:29:00Z"))).toBeNull();
  expect(issuerSlotStart(new Date("2026-11-27T18:00:00Z"))).toBeNull();
 });
 it("rejects invalid or oversized capacity reservations",()=>{
  const slot="2026-11-30T14:30:00.000Z";
  expect(parseIssuerGrant({status:"claimed",slot,limit:25,cpuBudgetMs:30000},slot)).toEqual({status:"claimed",slot,limit:25,cpuBudgetMs:30000});
  expect(parseIssuerGrant({status:"claimed",slot,limit:26,cpuBudgetMs:30000},slot)).toEqual({status:"unavailable"});
  expect(parseIssuerGrant({status:"claimed",slot,limit:25,cpuBudgetMs:30001},slot)).toEqual({status:"unavailable"});
  expect(parseIssuerGrant({status:"paused"},slot)).toEqual({status:"paused"});
 });
 it("does not repeat recently verified or incomplete issuers during maintenance",()=>{
  const now=new Date("2026-11-30T15:00:00Z");
  expect(issuerWorkDue("verified","2026-11-29T15:00:00Z",now)).toBe(false);
  expect(issuerWorkDue("verified","2026-08-01T15:00:00Z",now)).toBe(true);
  expect(issuerWorkDue("unavailable","2026-11-29T14:00:00Z",now)).toBe(true);
  expect(issuerWorkDue("incomplete","2026-11-28T15:00:00Z",now)).toBe(false);
 });
});
