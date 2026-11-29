import {describe,it,expect} from "vitest";
import {parseHoldingTickerRequest} from "./holding-quote-request";
describe("private ticker-only request",()=>{
it("accepts supported ticker strings and deduplicates",()=>expect(parseHoldingTickerRequest(["ZZTEST","AAPL","ZZTEST"])).toEqual(["AAPL","ZZTEST"]));
it("rejects quantities and portfolio row objects",()=>expect(parseHoldingTickerRequest([{ticker:"AAPL",quantity:1}])).toBeNull());
it("rejects malformed tickers and oversized lists",()=>{expect(parseHoldingTickerRequest(["AAPL,MSFT"])).toBeNull();expect(parseHoldingTickerRequest(Array(121).fill("AAPL"))).toBeNull();});
});
