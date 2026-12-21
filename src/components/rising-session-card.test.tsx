import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { RisingSessionCard } from "./rising-session-card";
import type { SessionQuote } from "../lib/market/session-quote";

const read = vi.hoisted(() => vi.fn());
vi.mock("./use-session-quotes", () => ({useSessionQuoteReading:read}));

const now = new Date("2026-12-21T18:00:00Z");
const members = [{symbol:"AAA",name:"Alpha Corporation"},{symbol:"BBB",name:"Beta Corporation"}];
const quote: SessionQuote = {price:137.49,previousClose:100,changePercent:37.49,asOf:"2026-12-21T17:59:00Z",
  previousCloseAsOf:"2026-12-18T05:00:00Z",session:"regular",status:"current",feed:"iex",priceKind:"last-trade"};

beforeEach(() => {
 read.mockReset();
 read.mockReturnValue({quotes:{AAA:quote},snapshots:{},checkedAt:now.valueOf()});
});

it("shows a logo and signed gain with provenance, and places Ranked beneath the list", () => {
 const view=renderToStaticMarkup(<RisingSessionCard members={members} rankedSession="2026-12-18" now={now}/>);
 expect(read).toHaveBeenCalledWith(["AAA","BBB"],60_000);
 expect(view).toContain("Biggest gains among rising stocks");
 expect(view).toContain('href="/ranked?view=rising"');
 expect(view).toContain("Alpha");
 expect(view).toContain("+37.49%");
 expect(view).toContain('data-brand="fallback"');
 expect(view).not.toContain("Quote details");
 expect(view).not.toContain("Rising steadily");
 expect(view.indexOf("Ranked top 30")).toBeGreaterThan(view.indexOf("+37.49%"));
 expect(view).toContain("IEX");
 expect(view).toContain("17:59:00.000Z");
 expect(view).not.toContain("137.49");
 expect(view).not.toContain("Beta");
});

it("keeps closed, no reliable prices and no gains distinguishable", () => {
 const weekend=renderToStaticMarkup(<RisingSessionCard members={members} now={new Date("2026-12-26T18:00:00Z")}/>);
 expect(read).toHaveBeenLastCalledWith([],60_000);
 expect(weekend).toContain("while the market is closed");
 expect(weekend).not.toContain("+37.49%");
 read.mockReturnValueOnce({quotes:{AAA:{...quote,status:"stale"}},snapshots:{},checkedAt:now.valueOf()});
 expect(renderToStaticMarkup(<RisingSessionCard members={members} now={now}/>)).toContain("No current-session quotes");
 read.mockReturnValueOnce({quotes:{AAA:{...quote,price:99}},snapshots:{},checkedAt:now.valueOf()});
 expect(renderToStaticMarkup(<RisingSessionCard members={members} now={now}/>)).toContain("No gains among");
});

it("shows a valid quote received after Today’s last clock tick", () => {
 const checkedAt=new Date("2026-12-21T18:00:10Z").valueOf();
 read.mockReturnValueOnce({quotes:{AAA:{...quote,asOf:"2026-12-21T18:00:08Z"}},snapshots:{},checkedAt});
 const view=renderToStaticMarkup(<RisingSessionCard members={members} now={now}/>);
 expect(view).toContain("+37.49%");
 expect(view).toContain("18:00:08.000Z");
});
