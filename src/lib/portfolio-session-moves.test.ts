import {describe, expect, it} from "vitest";
import {isCurrentPortfolioMark, portfolioMarketDay, retainPortfolioSessionMoves} from "./portfolio-delayed";

const key = "DEMO,FICT";
const at = (date:string) => Date.parse(date);
const first = {price:12.5, asOf:"2026-12-21T14:30:00Z", dayChangeBps:25, previousClose:12.47};
const current = "2026-12-21T14:46:00Z";
const later = "2026-12-21T15:00:00Z";
const completed = {session:"2026-12-18", changes:{DEMO:70,FICT:-40}, source:"Fixture split close", adjustmentMethod:"split"} as const;

describe("verified daily move retention",()=>{
  it("keeps the last verified move with its original timestamp on a partial or failed poll, not a price",()=>{
    const sessionMoves = retainPortfolioSessionMoves(undefined,key,{FICT:first},at(current));
    const next = retainPortfolioSessionMoves(sessionMoves,key,{},at(later));
    expect(next?.moves.FICT).toEqual({dayChangeBps:25,asOf:first.asOf});
    expect(isCurrentPortfolioMark(first,at(later))).toBe(true);
    expect(isCurrentPortfolioMark(first,at("2026-12-21T21:30:00Z"))).toBe(false);
    const reading={key,now:at(later),marks:{},sessionMoves:next,completed};
    expect(portfolioMarketDay(reading)?.kind).toBe("completed");
    expect(portfolioMarketDay(reading,{includeRetained:true})).toEqual({
      kind:"live",session:"2026-12-21",changes:{FICT:25},source:"Alpaca delayed SIP",
      retainedAsOf:{FICT:first.asOf},completedFallback:completed,
    });
    expect(reading.marks).toEqual({});
  });

  it("prefers a fresh verified move (including an actual zero), and makes completed fallbacks separate",()=>{
    const prior = retainPortfolioSessionMoves(undefined,key,{FICT:first},at(current));
    const marks = {FICT:{price:12.5,asOf:"2026-12-21T14:44:00Z",dayChangeBps:0},DEMO:{price:8,asOf:"2026-12-21T14:45:00Z"}};
    const sessionMoves=retainPortfolioSessionMoves(prior,key,marks,at(later));
    const day=portfolioMarketDay({key,now:at(later),marks,sessionMoves,completed},{includeRetained:true});
    expect(day?.changes).toEqual({FICT:0});
    expect(day?.retainedAsOf).toBeUndefined();
    expect(day?.completedFallback).toEqual(completed);
  });

  it("never retains early, invalid, other-symbol, or absent changes",()=>{
    expect(retainPortfolioSessionMoves(undefined,key,{
      TEST:first, DEMO:{...first,asOf:"2026-12-21T14:41:00Z"}, FICT:{...first,dayChangeBps:NaN},
    },at(current))).toBeUndefined();
  });

  it("expires at delayed close, never crosses sessions or holding keys, and preserves the existing dated completed fallback",()=>{
    const sessionMoves=retainPortfolioSessionMoves(undefined,key,{FICT:first},at(current));
    const closed=at("2026-12-21T21:15:00Z");
    const nextSession=at("2026-12-22T15:00:00Z");
    expect(retainPortfolioSessionMoves(sessionMoves,key,{},closed)).toBeUndefined();
    expect(retainPortfolioSessionMoves(sessionMoves,key,{},nextSession)).toBeUndefined();
    expect(retainPortfolioSessionMoves(sessionMoves,"DEMO",{},at(later))).toBeUndefined();
    expect(portfolioMarketDay({key:"DEMO",now:at(later),marks:{},sessionMoves},{includeRetained:true})).toBeNull();
    expect(portfolioMarketDay({key,now:closed,marks:{},sessionMoves,completed},{includeRetained:true})).toEqual({
      kind:"completed",session:completed.session,source:completed.source,changes:completed.changes,
    });
  });
});
