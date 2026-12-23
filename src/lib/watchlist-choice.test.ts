import {expect,it} from "vitest";
import {chooseWatchlistCategory,readWatchlistChoice,finishWatchlistChoice} from "./watchlist-choice";
it("cancels without producing a mutation choice and does not settle a newer request with an old one",async()=>{
 const first=chooseWatchlistCategory("AAPL",null),request=readWatchlistChoice()!;
 expect(request).toEqual({symbol:"AAPL",current:null});
 finishWatchlistChoice(request,null);expect(await first).toBeNull();
 const second=chooseWatchlistCategory("NVDA","volatile"),next=readWatchlistChoice()!;
 finishWatchlistChoice(request,"normal");expect(readWatchlistChoice()).toBe(next);
 finishWatchlistChoice(next,"normal");expect(await second).toBe("normal");
 expect(readWatchlistChoice()).toBeNull();
});
